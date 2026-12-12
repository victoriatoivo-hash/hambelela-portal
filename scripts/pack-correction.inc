function current_user():array{return ['id'=>null,'name'=>'Pack reconciliation migration'];}
function rp_user():array{return current_user();}
function rp_latest_snapshot_id(PDO $pdo):int{return (int)$pdo->query("SELECT id FROM cw_sync_batches WHERE is_successful_snapshot=1 AND status='completed' ORDER BY completed_at DESC,id DESC LIMIT 1")->fetchColumn();}
function correct_reviewed_links(PDO $db,array $report):array {
    require_once BASE_PATH.'/shared/cost-workbook.php';
    require_once BASE_PATH.'/shared/cost-workbook-pricing-master.php';
    require_once BASE_PATH.'/shared/cost-workbook-pricing-autosave.php';
    require_once BASE_PATH.'/shared/cost-workbook-cost-linking.php';
    $settings=$db->query("SELECT setting_key,setting_value FROM cw_settings")->fetchAll(PDO::FETCH_KEY_PAIR);
    $changes=[];
    foreach(['GCP001'=>[296,34411,'2026-12-11 14:44:37','Gelatin source incompatible with vegan HPMC'],
             'BDR001'=>[287,33898,'2026-12-11 14:52:15','Black rod source applied to wooden variant. Verify per-pack conversion and variation before linking.']] as $code=>[$pid,$parent,$updated,$why]){
        $e=$report['evidence'][$code];
        if(empty($e['product']['woo_product_id']))continue;
        $live=$e['live'][0]??[];
        if((int)($live['id']??0)!==$parent)throw new Exception('Store changed');
        if($code==='GCP001'&&(strpos($live['description'],'HPMC')===false||strpos($live['description'],'50 capsules')===false||(float)$live['price']!==48.0))throw new Exception('Specification changed');
        if($code==='BDR001'&&(strpos($live['description'],'10 rods per pack')===false||count($e['live'])!==3||array_diff(['Wooden','Black'],array_column($e['live'],'name'))))throw new Exception('Variants changed');
        $input=['product_id'=>$pid,'website_product_id'=>$parent,'website_variation_id'=>0];
        $plan=rpl_unlink_preview($db,$input,$settings);
        if($plan['product']['short_code']!==$code||$plan['product']['updated_at']!==$updated||$plan['prices']||count($plan['drafts'])!==($code==='GCP001'?1:0))throw new Exception('Recheck backup');
        foreach($plan['drafts'] as $draft){
            if((int)$draft['id']!==241||(int)$draft['revision']!==7||hash('sha256',$draft['payload_json'])!=='49affdf450685064baff5c0b482121c72d9ba5851e4c612dedce57f0f13f08e6')throw new Exception('Draft changed');
        }
        $changes[$code]=rpl_unlink($db,$input+['confirmed'=>true,'reason'=>$why,'token'=>$plan['token']],$settings);
    }
    return $changes;
}
