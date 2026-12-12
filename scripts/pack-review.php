<?php
declare(strict_types=1);
if(PHP_SAPI!=='cli' && !defined('PACK_REVIEW_JOB'))exit;
function pack_review(PDO $db):array {
    $db->exec('START TRANSACTION READ ONLY');
    try {
        $batch=(int)$db->query("SELECT id FROM cw_sync_batches WHERE is_successful_snapshot=1 AND status='completed' ORDER BY completed_at DESC,id DESC LIMIT 1")->fetchColumn();
        $sources=$db->query("SELECT p.id,p.short_code,p.product_name,p.costing_basis,p.base_unit,p.woo_product_id,p.woo_variation_id,p.woo_sku,
            s.supplier_name,s.id source_id,s.total_purchased_quantity,s.manual_reference,i.invoice_number,i.approval_status,
            l.id line_id,l.quantity,l.purchase_unit,l.pack_size,l.supplier_sku,l.product_description,c.id cost_id,c.base_quantity,
            c.supplier_cost_used,c.transport_cost_used,c.landed_cost_per_base,c.status_key,c.currency
            FROM cw_cost_products p LEFT JOIN cw_cost_product_sources s ON s.product_id=p.id AND s.active=1
            LEFT JOIN cw_supplier_invoice_lines l ON l.id=s.supplier_invoice_line_id
            LEFT JOIN cw_supplier_invoices i ON i.id=l.supplier_invoice_id
            LEFT JOIN cw_landed_product_costs c ON c.id=(SELECT x.id FROM cw_landed_product_costs x WHERE x.product_source_id=s.id ORDER BY x.calculation_version DESC,x.id DESC LIMIT 1)
            WHERE p.active=1 AND (p.costing_basis IN ('count','ready_made') OR p.product_name REGEXP 'capsul|diffuser|pack|sticks|hpmc|gelatin|rods' OR l.pack_size>1 OR l.purchase_unit='pack') ORDER BY p.short_code,s.id")->fetchAll();
        $sites=$db->query("SELECT product_id,variation_id,product_name,variation_name,sku,attributes,active_price_inc_vat,stock_quantity,manage_stock,synced_at FROM cw_product_snapshots WHERE sync_batch_id=$batch AND (product_name REGEXP 'capsul|diffuser|hpmc|sticks|rods' OR product_id IN (SELECT woo_product_id FROM cw_cost_products WHERE active=1 AND costing_basis IN ('count','ready_made')))")->fetchAll();
        $prices=$db->query("SELECT r.id,r.product_id,r.woo_product_id,r.woo_variation_id,r.size_conversion_id,v.selling_price_inc_vat,v.total_cost_ex_vat-v.packaging_cost_ex_vat AS product_cost_per_unit,v.packaging_cost_ex_vat FROM cw_retail_prices r JOIN cw_retail_price_versions v ON v.retail_price_id=r.id AND v.version_no=r.current_version JOIN cw_cost_products p ON p.id=r.product_id AND p.costing_basis IN ('count','ready_made') WHERE r.active=1")->fetchAll();
        $drafts=$db->query("SELECT id,revision,JSON_UNQUOTE(JSON_EXTRACT(payload_json,'$.product_id')) product_id,JSON_UNQUOTE(JSON_EXTRACT(payload_json,'$.website_key')) website_key,JSON_UNQUOTE(JSON_EXTRACT(payload_json,'$.selling_price_inc_vat')) price FROM cw_retail_sheet_drafts WHERE active=1 AND JSON_EXTRACT(payload_json,'$.product_id')>0")->fetchAll();
        return compact('batch','sources','sites','prices','drafts');
    }finally{$db->exec('ROLLBACK');}
}

function pack_evidence(PDO $db,array $report):array {
    require_once dirname(__DIR__,2).'/shared/woocommerce.php';
    $result=[];
    foreach($report['sources'] as $row){
        if(!in_array($row['short_code'],['GCP001','BDR001'],true))continue;
        $pid=(int)$row['id'];$parent=(int)($row['woo_product_id']?:($row['short_code']==='GCP001'?34411:33898));
        $source=(int)$row['source_id'];
        $product=$db->query("SELECT * FROM cw_cost_products WHERE id=$pid")->fetch();
        $drafts=$db->query("SELECT * FROM cw_retail_sheet_drafts WHERE active=1 AND (JSON_UNQUOTE(JSON_EXTRACT(payload_json,'$.product_id'))='$pid' OR JSON_UNQUOTE(JSON_EXTRACT(payload_json,'$.website_key')) LIKE '$parent:%')")->fetchAll();
        $prices=$db->query("SELECT * FROM cw_retail_prices WHERE active=1 AND (product_id=$pid OR woo_product_id=$parent)")->fetchAll();
        $costs=$db->query("SELECT * FROM cw_landed_product_costs WHERE product_source_id=$source")->fetchAll();
        $live=[];
        if($parent){
            try{
                $items=[wc_get('products/'.$parent)];
                if(($items[0]['type']??'')==='variable')$items=array_merge($items,wc_get('products/'.$parent.'/variations',['per_page'=>100]));
                foreach($items as $item)$live[]=array_intersect_key($item,array_flip(['id','name','type','description','short_description','sku','stock_quantity','manage_stock','price','regular_price','sale_price','attributes','permalink']));
            }catch(Throwable $e){$live=['error'=>'Store read unavailable'];}
        }
        $result[$row['short_code']]=compact('product','drafts','prices','costs','live');
    }
    return $result;
}

if(PHP_SAPI==='cli'&&realpath($_SERVER['SCRIPT_FILENAME'])===__FILE__){
    require_once dirname(__DIR__).'/shared/database.php';
    echo json_encode(pack_review(db()),JSON_PRETTY_PRINT|JSON_THROW_ON_ERROR),PHP_EOL;
}
