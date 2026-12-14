<?php
// The owner, invoice and media requests have already been checked by shipments.php.
header('Cache-Control: private, no-store');
if($_SERVER['REQUEST_METHOD']==='GET'){
    if(!isset($_GET['tools'])){
        header('Location: /planner.php#'.($id?'shipment/'.$id:'shipments'),true,303);
        exit;
    }
    if(!$i||!$t){http_response_code(404);exit;}
    header('Content-Type: text/html; charset=utf-8');
    header("Content-Security-Policy: default-src 'none'; frame-ancestors 'none'; form-action 'none'");
    if($_GET['tools']==='receiving'){
        mt_render_receiving($i,$t,true);
        mt_render_warehouse_admin($i,$t);
    }else{
        foreach(mt_parcels($id) as $p){
            if((int)$p['id']!==(int)$_GET['tools'])continue;
            mt_render_allocations($i,$p,true,mt_paid($i,$t));
            echo '<details><summary>Detailed history and photos</summary><ol>';
            mt_history($p,'/shipments.php?id='.$id.'&photo=');
            echo '</ol></details>';
            mt_render_history_editor($i,$p,mt_paid($i,$t));
        }
    }
    exit;
}
if(isset($_POST['studio'])){
    header('Content-Type: application/json; charset=utf-8');
    try{
        if(!$i||!valid_csrf()||(int)$_POST['studio']!==$owner){
            http_response_code(403);throw new InvalidArgumentException('Refresh your session.');
        }
        $action=$_POST['action']??'';
        if(!in_array($action,['correct_contents','pickup_eta','retract_stage','confirm_contents','plan_dispatch','dispatch','update','pay','enable','parcel','correct_time','amend_history','receive_item','reverse_item','allocate_items','amend_receipt_date','historical_allocate','warehouse_photo','warehouse_withdraw','rotate'],true))
            throw new InvalidArgumentException('Unknown shipment action.');
        if($action==='update'&&isset($_POST['stage'])&&empty($_POST['clock']))
            throw new InvalidArgumentException('Choose the actual time of this update.');
        $images=in_array($action,['update','warehouse_photo'],true)?mt_images($_FILES['photos']??[]):[];
        mt_save($id,$owner,$_POST,$images);
        echo '{"ok":true}';
    }catch(InvalidArgumentException $e){
        if(http_response_code()<400)http_response_code(422);
        echo json_encode(['ok'=>false,'message'=>$e->getMessage()]);
    }catch(Throwable $e){
        http_response_code(500);echo '{"ok":false,"message":"Could not save the shipment. Reload and try again."}';
    }
    exit;
}
