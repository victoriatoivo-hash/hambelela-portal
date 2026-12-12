<?php
declare(strict_types=1);
require_once __DIR__.'/cost-workbook-pieces.php';

// Internal staging service. The checkout adapter owns the order transaction,
// location permission check and the decision about whether to restock.
function piece_available(PDO $db,int $location,int $packId):int {
    $q=$db->prepare("SELECT b.available,i.stock_mode,p.pieces FROM cw_piece_packs p
        JOIN cw_piece_items i ON i.product_id=p.product_id
        JOIN cw_piece_balances b ON b.product_id=i.product_id AND b.location_id=?
        AND b.pack_id=IF(i.stock_mode='shared',0,p.id) WHERE p.id=?");
    $q->execute([$location,$packId]);
    $row=$q->fetch();
    if(!$row)throw new DomainException('Reconcile this location first.');
    return $row['stock_mode']==='shared'?intdiv((int)$row['available'],piece_count($row['pieces'])):(int)$row['available'];
}

function piece_line(PDO $db,int $location,int $packId):array {
    $q=$db->prepare('SELECT p.id,p.product_id,p.website_key,p.sku,p.pieces,i.stock_mode
        FROM cw_piece_packs p JOIN cw_piece_items i ON i.product_id=p.product_id WHERE p.id=? LOCK IN SHARE MODE');
    $q->execute([$packId]);
    $pack=$q->fetch();
    if(!$pack)throw new DomainException('Unknown pack.');
    return ['location'=>$location,'item'=>(int)$pack['product_id'],'pack'=>$packId,
        'variation'=>$pack['website_key'],'sku'=>$pack['sku'],'pieces'=>piece_count($pack['pieces']),
        'mode'=>$pack['stock_mode'],'held'=>0,'sold'=>0,'returned'=>0];
}

// Each event changes the absolute quantities on the specified order lines.
// A refund that does not restock leaves "returned" unchanged. Cancel a hold
// by setting it to zero. Packing uses its own stable operation and line IDs.
function piece_event(PDO $db,string $order,int $revision,string $event,array $changes):array {
    if(!$db->inTransaction()||!$order||!$event||!$changes||strlen($order)>120||strlen($event)>190)
        throw new DomainException('An order transaction and stable identifiers are required.');
    $db->exec('SAVEPOINT pack_event');
    try{
        $q=$db->prepare("INSERT INTO cw_piece_orders VALUES(?,0,'{}') ON DUPLICATE KEY UPDATE order_key=order_key");
        $q->execute([$order]);
        $q=$db->prepare('SELECT * FROM cw_piece_orders WHERE order_key=? FOR UPDATE');
        $q->execute([$order]);$state=$q->fetch();
        ksort($changes);
        $hash=hash('sha256',json_encode([$order,$revision,$changes],JSON_THROW_ON_ERROR));
        $db->prepare("INSERT INTO cw_piece_events(event_key,order_key,request_hash,movements) VALUES(?,?,?,'') ON DUPLICATE KEY UPDATE event_key=event_key")->execute([$event,$order,$hash]);
        $q=$db->prepare('SELECT * FROM cw_piece_events WHERE event_key=? FOR UPDATE');
        $q->execute([$event]);$prior=$q->fetch();
        if($prior['movements']!==''){
            if(!hash_equals($prior['request_hash'],$hash))throw new DomainException('Conflicting stock event.');
            $db->exec('RELEASE SAVEPOINT pack_event');
            return json_decode($prior['movements'],true);
        }
        if((int)$state['revision']!==$revision)throw new DomainException('Reload current order quantities.');
        $lines=json_decode($state['lines_json'],true,512,JSON_THROW_ON_ERROR);
        $moves=[];$deltas=[];
        foreach($changes as $lineId=>$change){
            $location=piece_count($change['location']??null);
            $pack=piece_count($change['pack']??null);
            $line=$lines[$lineId]??piece_line($db,$location,$pack);
            if($line['location']!==$location||$line['pack']!==$pack||isset($line['packed']))throw new DomainException('Line identity changed.');
            $pool=$location.':'.$line['item'].':';
            $pieces=$line['pieces'];
            if(isset($change['packed'])){
                if(isset($lines[$lineId])||$line['mode']!=='prepacked'||array_intersect(['held','sold','returned'],array_keys($change)))throw new DomainException('Invalid packing operation.');
                $packs=piece_count($change['packed']);
                $line['packed']=$packs;
                $deltas[$pool.'0']=($deltas[$pool.'0']??0)-$pieces*$packs;
                $deltas[$pool.$pack]=($deltas[$pool.$pack]??0)+$packs;
                $moved=-$packs;
            }else{
                $next=[];
                foreach(['held','sold','returned'] as $field){
                    $n=$change[$field]??null;
                    $next[$field]=($n===0||$n==='0')?0:piece_count($n);
                }
                if($next['sold']<$line['sold']||$next['returned']<$line['returned']||$next['returned']>$next['sold'])
                    throw new DomainException('Invalid cumulative sale or restock.');
                $moved=$line['held']+$line['sold']-$line['returned']-$next['held']-$next['sold']+$next['returned'];
                $line=$next+$line;
                $shared=$line['mode']==='shared';
                $balance=$pool.($shared?0:$pack);
                $deltas[$balance]=($deltas[$balance]??0)+$moved*($shared?$pieces:1);
            }
            $lines[$lineId]=$line;
            $moves[$lineId]=$line+['packs_moved'=>$moved,'base_quantity'=>$moved*$pieces];
        }
        ksort($deltas);
        $read=$db->prepare('SELECT available FROM cw_piece_balances WHERE location_id=? AND product_id=? AND pack_id=? FOR UPDATE');
        $write=$db->prepare('UPDATE cw_piece_balances SET available=available+? WHERE location_id=? AND product_id=? AND pack_id=?');
        foreach($deltas as $key=>$amount){
            $ids=explode(':',$key);
            $read->execute($ids);$remaining=$read->fetchColumn();
            if($remaining===false||!is_int($amount)||(int)$remaining+$amount<0)throw new DomainException('Insufficient reconciled stock.');
            $write->execute(array_merge([$amount],$ids));
        }
        $db->prepare('UPDATE cw_piece_orders SET revision=revision+1,lines_json=? WHERE order_key=?')->execute([json_encode($lines,JSON_THROW_ON_ERROR),$order]);
        $db->prepare('UPDATE cw_piece_events SET movements=? WHERE event_key=?')->execute([json_encode($moves,JSON_THROW_ON_ERROR),$event]);
        $db->exec('RELEASE SAVEPOINT pack_event');
        return $moves;
    }catch(Throwable $e){
        if($db->inTransaction())$db->exec('ROLLBACK TO SAVEPOINT pack_event');
        throw $e;
    }
}

// Opening balances require a physical count by location. Only a trusted
// stock adapter may call this after checking the operator's permissions.
function piece_open_balance(PDO $db,int $location,int $item,int $pack,int $quantity,string $reference):void {
    if($location<1||$item<1||$pack<0||$quantity<0||trim($reference)===''||strlen($reference)>190)
        throw new DomainException('Provide a location, a count and its reconciliation reference.');
    if($pack){
        $line=piece_line($db,$location,$pack);
        if($line['item']!==$item||$line['mode']!=='prepacked')throw new DomainException('Finished stock requires a prepacked item.');
    }elseif(!$db->query("SELECT product_id FROM cw_piece_items WHERE product_id=$item")->fetchColumn()){
        throw new DomainException('Unknown stock item.');
    }
    $db->prepare('INSERT INTO cw_piece_balances(location_id,product_id,pack_id,available,reconciliation) VALUES(?,?,?,?,?)')
        ->execute([$location,$item,$pack,$quantity,$reference]);
}
