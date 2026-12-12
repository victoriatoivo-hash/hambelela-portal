<?php
declare(strict_types=1);
require __DIR__.'/product-unit-draft-linking.php';
require_once BASE_PATH.'/shared/cost-workbook-supplier-sheet.php';
require_once BASE_PATH.'/shared/piece-stock.php';
$sql=file_get_contents(BASE_PATH.'/apps/cost-manager/pack-migration.sql');
$pdo->exec($sql);
$pdo->exec($sql);
$fixtures=[
    ['capsule',100,100,300,276.54321,[100,500],'shared'],
    ['stick',10,100,70,119.87654,[10,100],'shared'],
    ['piece',1000,1,100,0,[10],'prepacked']
];
foreach($fixtures as $i=>[$unit,$quantity,$multiple,$amount,$transport,$sizes,$mode]){
    $pid=ins($pdo,'cw_cost_products',['product_name'=>$unit,'normalized_name'=>$unit,'short_code'=>'ITEM'.$i,'costing_basis'=>'count','base_unit'=>'each']);
    $sid=ins($pdo,'cw_cost_product_sources',['product_id'=>$pid,'source_type'=>'manual','manual_reference'=>'TEST','cost_date'=>rpm_today(),'total_purchased_quantity'=>$quantity,'total_supplier_cost'=>$amount]);
    $costId=ins($pdo,'cw_landed_product_costs',['product_id'=>$pid,'product_source_id'=>$sid,'costing_basis'=>'count','base_unit'=>'each','base_quantity'=>$quantity,'supplier_cost_used'=>$amount,'transport_cost_used'=>$transport,'supplier_cost_per_base'=>$amount/$quantity,'transport_cost_per_base'=>$transport/$quantity,'landed_cost_per_base'=>($amount+$transport)/$quantity,'cost_date'=>rpm_today(),'status_key'=>'complete','calculation_hash'=>hash('sha256',$unit)]);
    $parent=900001+$i;
    foreach($sizes as $pieces){
        $sku='ITEM-'.$i.'-'.$pieces;
        ins($pdo,'cw_product_snapshots',['product_id'=>$parent,'variation_id'=>$pieces,'sku'=>$sku,'product_name'=>$unit,'variation_name'=>'size','product_type'=>'variation','sync_batch_id'=>$batch,'active_price_inc_vat'=>115,'stock_quantity'=>3,'manage_stock'=>1]);
        $config=['product_id'=>$pid,'source_id'=>$sid,'cost_id'=>$costId,'piece'=>$unit,'specification'=>$unit,'verified_spec'=>$unit,'verified'=>true,'stock_mode'=>$mode,'multiplier'=>$multiple,'received'=>$quantity*$multiple,'website_key'=>$parent.':'.$pieces,'sku'=>$sku,'pieces'=>$pieces];
        blocked(fn()=>piece_configure($pdo,['sku'=>'wrong']+$config),'SKU mismatch');
        blocked(fn()=>piece_configure($pdo,['multiplier'=>0]+$config),'zero conversion');
        piece_configure($pdo,$config);
        $catalog=rpm_sources($pdo);
        $product=rpm_find($catalog['products'],'id',$pid);
        $pack=$product['piece_packs'][$config['website_key']];
        $ids[$i][$pieces]=(int)$pack['id'];
        $body=['product_id'=>$pid,'website_key'=>$config['website_key'],'website_confirmed'=>true,'size_conversion_id'=>$pack['size_id'],'selling_price_inc_vat'=>115,'packaging_mode'=>'manual','packaging_manual_cost'=>$pieces===500?3:1,'packaging_confirmed'=>true,'effective_date'=>rpm_today()];
        $row=rpm_preview($catalog,$settings,$body);
        $expected=($amount+$transport)*$pieces/($quantity*$multiple);
        near($row['product_cost_per_unit'],$expected,'Landed pack');
        near($row['total_cost_ex_vat'],$expected+$body['packaging_manual_cost'],'Per-pack packaging');
        near($row['profit_per_unit'],100-$row['total_cost_ex_vat'],'Ex VAT profit');
        if($mode==='shared')check($row['stock_cost']===null,'Overlapping stock counted');
        blocked(fn()=>rpm_preview($catalog,$settings,['size_conversion_id'=>0]+$body),'Each fallback');
        $rows=rpd_website_rows(rpm_rows($pdo,$catalog,$settings),$catalog,$settings);
        $visible=array_values(array_filter($rows,fn($r)=>$r['website_key']===$body['website_key']));
        check(count($visible)===1,'Duplicate or missing retail pack');
        near($visible[0]['product_cost_per_unit'],$expected,'Workbook pack row');
        $body['source_token']=$row['source_token'];
        $body['request_id']=bin2hex(random_bytes(16));
        rpm_save($pdo,$body,$settings);
    }
    check(!$pdo->query("SELECT COUNT(*) FROM cw_piece_balances WHERE product_id=$pid")->fetchColumn(),'Purchase created stock');
    piece_open_balance($pdo,1,$pid,0,$quantity*$multiple,'fixture physical count');
    if($mode==='prepacked')piece_open_balance($pdo,1,$pid,$ids[2][10],0,'fixture physical count');
}
function movePacks(PDO $db,string $order,int $revision,string $event,array $changes):array {
    $db->beginTransaction();
    try{$moves=piece_event($db,$order,$revision,$event,$changes);$db->commit();return $moves;}
    catch(Throwable $e){if($db->inTransaction())$db->rollBack();throw $e;}
}
function qty(int $pack,int $held,int $sold,int $returned=0,int $location=1):array {
    return compact('location','pack','held','sold','returned');
}
$big=$ids[0][500];$small=$ids[0][100];$box=$ids[2][10];
movePacks($pdo,'order-A',0,'hold',[qty($big,1,0)]);
movePacks($pdo,'order-A',1,'sale',[qty($big,0,1)]);
movePacks($pdo,'order-A',1,'sale',[qty($big,0,1)]);
check(piece_available($pdo,1,$small)===95,'Expected 9500 remaining');
movePacks($pdo,'order-A',2,'edit',[qty($big,0,2)]);
$pdo->exec("UPDATE cw_piece_packs SET pieces=250 WHERE id=$big");
movePacks($pdo,'order-A',3,'refund',[qty($big,0,2,1)]);
check(piece_available($pdo,1,$small)===95,'Original line multiplier required');
$pdo->exec("UPDATE cw_piece_packs SET pieces=500 WHERE id=$big");
movePacks($pdo,'order-B',0,'pending',[qty($small,3,0)]);
movePacks($pdo,'order-B',1,'failed',[qty($small,0,0)]);
check(piece_available($pdo,1,$small)===95,'Payment failure');
check(piece_available($pdo,1,$ids[1][10])===100,'Stick pack count');
movePacks($pdo,'sticks',0,'mixed',[qty($ids[1][10],0,1),qty($ids[1][100],0,1)]);
check(piece_available($pdo,1,$ids[1][10])===89,'Same stick pool');
movePacks($pdo,'packing',0,'pack',[['location'=>1,'pack'=>$box,'packed'=>10]]);
movePacks($pdo,'boxed',0,'send',[qty($box,0,3)]);
check(piece_available($pdo,1,$box)===7,'Finished pack sale');
check((int)$pdo->query("SELECT available FROM cw_piece_balances WHERE location_id=1 AND product_id=$pid AND pack_id=0")->fetchColumn()===900,'Double deduction');
$pool=(int)$pdo->query("SELECT product_id FROM cw_piece_packs WHERE id=$big")->fetchColumn();
piece_open_balance($pdo,2,$pool,0,550,'fixture physical count');
blocked(fn()=>movePacks($pdo,'mixed',0,'short',[qty($big,0,1,0,2),qty($small,0,1,0,2)]),'Combined cart oversold');
check(piece_available($pdo,2,$small)===5,'Mixed cart rollback');
echo "Pack conversion, costs, packaging, order snapshots, idempotency and balance checks passed\n";
// Hold the first sale open until a second connection is competing for its pool.
if(($argv[1]??'')!=='skip-race'){
    $pdo->beginTransaction();
    piece_event($pdo,'site-1',0,'site-commit',[qty($big,0,1,0,2)]);
    $worker=<<<'WORKER'
require 'shared/piece-stock.php';
$db=new PDO(getenv('CW_TEST_DSN'),'root','',[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC]);
$db->beginTransaction();
echo "ready\n";
try {
    piece_event($db,'till-1',0,'till-commit',[['location'=>2,'pack'=>(int)$argv[1],'held'=>0,'sold'=>1,'returned'=>0]]);
    $db->commit();
    echo "oversold";
}catch(DomainException $e){
    $db->rollBack();echo $e->getMessage();
}
WORKER;
    $proc=proc_open([getenv('PHP_BIN')?:PHP_BINARY,'-r',$worker,(string)$small],[1=>['pipe','w']],$pipes,BASE_PATH);
    check(trim(fgets($pipes[1]))==='ready','Worker startup');
    usleep(150000);
    check(proc_get_status($proc)['running'],'Second transaction failed to wait');
    $pdo->commit();
    check(stream_get_contents($pipes[1])==='Insufficient reconciled stock.','Concurrent checkout oversold');
    fclose($pipes[1]);proc_close($proc);
    check(piece_available($pdo,2,$small)===0,'Pool must have only 50 loose pieces');
    echo "Concurrent checkout serialized and second sale rejected\n";
}
