<?php
declare(strict_types=1);

function piece_count($number):int {
    if(!is_scalar($number)||is_bool($number)||!preg_match('/^[1-9][0-9]{0,8}$/D',(string)$number))
        throw new DomainException('Enter a positive whole count of up to nine digits.');
    return (int)$number;
}

function piece_receipt(array $cost,array $receipt):array {
    $packs=piece_count($receipt['purchased']??null);
    $multiple=piece_count($receipt['multiplier']??null);
    $received=piece_count($receipt['received']??null);
    if($received>$packs*$multiple||!in_array($cost['costing_basis'],['count','ready_made'],true)
        ||$cost['currency']!=='NAD'||$cost['status_key']!=='complete'||!is_numeric($cost['transport_cost_used'])||!is_numeric($cost['supplier_cost_used']))
        throw new DomainException('Check the approved count source, receipt, currency and freight.');
    $landed=(float)$cost['supplier_cost_used']+(float)$cost['transport_cost_used'];
    if($landed<=0)throw new DomainException('Check landed cost.');
    return ['purchased'=>$packs,'multiplier'=>$multiple,'received'=>$received,'landed'=>$landed,
        'per_piece'=>$landed/$received,'invoice'=>$receipt['invoice'],'piece'=>$receipt['piece'],
        'specification'=>$receipt['specification'],'stock_mode'=>$receipt['stock_mode']];
}

function piece_configure(PDO $db,array $input):void {
    $pid=piece_count($input['product_id']??null);
    $source=piece_count($input['source_id']??null);
    $db->beginTransaction();
    try{
        $db->query("SELECT setting_value FROM cw_settings WHERE setting_key='retail_low_margin_threshold' FOR UPDATE")->fetch();
        $state=si_sheet_state($db,$pid,$source,true);
        $product=$state['p'];
        $cost=$state['c'];
        if((int)$cost['id']!==(int)$input['cost_id']||!empty($product['woo_product_id']))throw new DomainException('Refresh and review any existing supplier links first.');
        $unit=trim($input['piece']??'');
        $spec=trim($input['specification']??'');
        $mode=$input['stock_mode']??'';
        if(!$unit||!$spec||!in_array($mode,['shared','prepacked'],true)||!in_array($input['verified']??null,[true,'on'],true))throw new DomainException('Verify unit, specification and stock mode.');
        $qty=$state['l']['quantity']??$state['s']['total_purchased_quantity'];
        if((int)$qty!=(float)$qty)throw new DomainException('Fractional supplier pack count.');
        $invoice=$state['i']['invoice_number']??$state['s']['manual_reference'];
        if(!$invoice)throw new DomainException('Missing source reference.');
        $basis=piece_receipt($cost,['invoice'=>$invoice,'purchased'=>(int)$qty,'piece'=>$unit,'specification'=>$spec,'stock_mode'=>$mode]+$input);
        $item=$db->query("SELECT * FROM cw_piece_items WHERE product_id=$pid")->fetch();
        if(!$item){
            if($db->query("SELECT id FROM cw_retail_prices WHERE product_id=$pid AND active=1")->fetchColumn())throw new DomainException('Reconcile existing retail rows first.');
            $db->prepare('INSERT INTO cw_piece_items VALUES(?,?,?,?)')->execute([$pid,$unit,$spec,$mode]);
        }elseif([$item['piece'],$item['specification'],$item['stock_mode']]!==[$unit,$spec,$mode])throw new DomainException('Stock specification differs.');
        $stored=$db->query("SELECT * FROM cw_piece_receipts WHERE source_id=$source")->fetch();
        if(!$stored)$db->prepare('INSERT INTO cw_piece_receipts VALUES(?,?,?,?,?,?,?)')->execute([$source,$pid,$cost['id'],$qty,$basis['multiplier'],$basis['received'],$invoice]);
        elseif((int)$stored['cost_id']!==(int)$cost['id']||(int)$stored['multiplier']!==$basis['multiplier']||(int)$stored['received']!==$basis['received'])throw new DomainException('Review the existing receipt before amending it.');
        $key=trim($input['website_key']??'');
        if($key===''&&(!empty($input['sku'])||($input['pieces']??'')!==''||!empty($input['verified_spec'])))throw new DomainException('Choose the exact website variation.');
        if($key!==''){
            if(!preg_match('/^([1-9][0-9]*):([0-9]+)$/D',$key,$parts))throw new DomainException('Select a website product and variation.');
            $pieces=piece_count($input['pieces']??null);
            $sku=trim($input['sku']??'');
            $site=$db->prepare("SELECT sku FROM cw_product_snapshots WHERE sync_batch_id=? AND product_id=? AND variation_id=? AND (variation_id>0 OR product_type='simple')");
            $site->execute([(int)$db->query("SELECT id FROM cw_sync_batches WHERE is_successful_snapshot=1 AND status='completed' ORDER BY completed_at DESC,id DESC LIMIT 1")->fetchColumn(),$parts[1],$parts[2]]);
            if(!$sku||$site->fetchColumn()!==$sku||($input['verified_spec']??'')!==$spec)throw new DomainException('Verify exact SKU and material before mapping.');
            foreach(['cw_cost_products','cw_retail_prices'] as $table){
                $check=$db->prepare("SELECT id FROM $table WHERE active=1 AND woo_product_id=? AND (COALESCE(woo_variation_id,0)=0 OR woo_variation_id=?)");
                $check->execute([$parts[1],$parts[2]]);
                if($check->fetchColumn())throw new DomainException('Resolve existing website identity first.');
            }
            $draft=$db->prepare("SELECT id FROM cw_retail_sheet_drafts WHERE active=1 AND JSON_UNQUOTE(JSON_EXTRACT(payload_json,'$.website_key'))=? LIMIT 1");
            $draft->execute([$key]);
            if($draft->fetchColumn())throw new DomainException('Reconcile the existing worksheet row before mapping.');
            $db->prepare('INSERT INTO cw_piece_packs(product_id,website_key,sku,pieces) VALUES(?,?,?,?)')->execute([$pid,$key,$sku,$pieces]);
        }
        cw_supplier_cost_audit($db,'cost_product',$pid,'piece_basis_verified',null,['basis'=>$basis,'source'=>$source,'website_key'=>$key,'pieces'=>$pieces??null]);
        $db->commit();
    }catch(Throwable $e){$db->rollBack();throw $e;}
}

// A mapped pack has its own pricing identity. Ordinary size IDs remain untouched.
const PIECE_SIZE_OFFSET=1000000000000;
function piece_sources(PDO $db,array &$products,array &$website):void {
    if(!$db->query("SHOW TABLES LIKE 'cw_piece_items'")->fetchColumn())return;
    $items=$db->query('SELECT * FROM cw_piece_items')->fetchAll();
    if(!$items)return;
    $items=array_column($items,null,'product_id');
    $receipts=array_column($db->query('SELECT r.*,c.costing_basis,c.status_key,c.currency,c.supplier_cost_used,c.transport_cost_used FROM cw_piece_receipts r JOIN cw_landed_product_costs c ON c.id=r.cost_id AND c.product_id=r.product_id')->fetchAll(),null,'cost_id');
    $packs=[];
    foreach($db->query('SELECT * FROM cw_piece_packs ORDER BY id') as $pack)$packs[$pack['website_key']]=$pack;
    $balances=[];
    foreach($db->query('SELECT * FROM cw_piece_balances') as $balance){
        $balances[$balance['product_id']][$balance['pack_id']][$balance['location_id']]=(int)$balance['available'];
    }
    $valid=[];
    foreach($website as &$site){
        $key=$site['product_id'].':'.$site['variation_id'];
        if(!isset($packs[$key]))continue;
        $pack=$packs[$key];
        $site['pack_reserved']=true;
        if(!$pack['sku']||$pack['sku']!==$site['sku'])continue;
        $pack['size_id']=PIECE_SIZE_OFFSET+(int)$pack['id'];
        $shared=$items[$pack['product_id']]['stock_mode']==='shared';
        $pack['availability']=[];
        foreach($balances[$pack['product_id']][$shared?0:$pack['id']]??[] as $location=>$qty){
            $pack['availability'][$location]=$shared?intdiv($qty,piece_count($pack['pieces'])):$qty;
        }
        $site['piece_pack']=$pack;
        $valid[$pack['product_id']][$key]=$pack;
    }unset($site);
    foreach($products as &$product){
        $pid=$product['id'];
        if(!isset($items[$pid]))continue;
        $product['piece_item']=$items[$pid];
        $product['piece_packs']=$valid[$pid]??[];
        $receipt=$receipts[$product['landed_cost_id']]??null;
        $product['landed_cost_per_base']=null;
        $product['base_unit']=$items[$pid]['piece'];
        $product['landed_status']='receipt_required';
        if($receipt&&$receipt['status_key']==='complete'&&$receipt['currency']==='NAD'){
            $basis=piece_receipt($receipt,$receipt+$items[$pid]);
            $product['piece_basis']=$basis;
            $product['landed_cost_per_base']=$basis['per_piece'];
            $product['supplier_cost_per_base']=$receipt['supplier_cost_used']/$basis['received'];
            $product['transport_cost_per_base']=$receipt['transport_cost_used']/$basis['received'];
            $product['landed_status']='complete';
        }
    }unset($product);
}

function piece_size(array $product,array $pack):array {
    $count=piece_count($pack['pieces']);
    return ['id'=>$pack['size_id'],'base_value'=>$count,'label'=>$count.' × '.$product['base_unit'],
            'measurement_type'=>'count','base_unit'=>$product['base_unit']];
}

function piece_supplier_rows(PDO $db,array &$rows):void {
    if(!$db->query("SHOW TABLES LIKE 'cw_piece_items'")->fetchColumn())return;
    $receipts=$db->query("SELECT i.*,r.* FROM cw_piece_items i JOIN cw_piece_receipts r ON i.product_id=r.product_id")->fetchAll();
    $byCost=array_column($receipts,null,'cost_id');
    foreach($rows as &$row){
        if(!in_array($row['costing_basis'],['count','ready_made'],true))continue;
        $row['can_configure_pack']=true;
        if(isset($byCost[$row['id']])){
            $row['piece_basis']=piece_receipt($row,$byCost[$row['id']]);
            $row['base_unit']=$row['piece_basis']['multiplier']===1?$row['piece_basis']['piece']:'supplier pack';
            $packs=$row['piece_basis']['purchased'];
            $row['supplier_cost_per_base']=$row['supplier_cost_used']/$packs;
            $row['transport_cost_per_base']=$row['transport_cost_used']/$packs;
            $row['landed_cost_per_base']=$row['piece_basis']['landed']/$packs;
        }
    }unset($row);
}
