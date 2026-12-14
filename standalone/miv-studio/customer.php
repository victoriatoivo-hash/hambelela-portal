<?php
// Included only after the established invoice grant. Never render the workspace payload.
function studio_customer(array $i,array $t): bool {
    if(!mt_table('miv_studio')||!mt_paid($i,$t))return false;
    $record=mt_row('SELECT info FROM miv_studio WHERE owner_id=?',[$i['owner']]);
    $s=json_decode($record['info']??'{}',true);
    $job=$s['orders'][$i['id']]??null;
    if(!$job)return false;
    $batches=array_column($s['batches'],null,'id');
    $labels=['Packed in China','Departed China','Arrived in South Africa','Departed South Africa','Arrived in Namibia','Customs cleared','Ready for collection'];
    $print=function($title,$time){
        if(!$time)return;
        echo '<li><small>'.h(mt_display(substr($time,0,10))).(strlen($time)>10?' · '.h(substr($time,11,5)).' CAT':'').'</small><strong>'.h($title).'</strong></li>';
    };
    echo '<section class="miv-card studioHistory"><h3>Tracking history</h3><ol class="mt-timeline mt-confirmed-timeline">';
    $print('Payment confirmed',$t['paid_on']);
    $print('Order placed',$job['ordered']);
    echo '</ol></section>';
    foreach($job['parcels'] as $n=>$p){
        $batch=$batches[$p['batch']]??null;
        $dates=$p['dates']??$batch['dates']??[];
        $route=isset($p['dates'])?$p:$batch;
        echo '<section class="miv-card studioHistory"><h3>Parcel '.($n+1).'</h3><ol class="mt-timeline mt-confirmed-timeline">';
        $print('Received at China warehouse',$p['at']);
        foreach($labels as $k=>$label){
            $print($label,$dates[$k]??null);
            if($k===2){
                foreach(['warehouse_sa','still_warehouse_sa','awaiting_collection_sa'] as $key)
                    $print(mt_label($key),$route['saEvents'][$key]['at']??null);
                $print('Collected in South Africa',$route['saCollection']??null);
            }
        }
        if(isset($p['handover']))$print($p['handover']['type']==='Collected'?'Collected':'Delivered',$p['handover']['at']);
        echo '</ol>';
        $pickup=$route['saEvents']['awaiting_collection_sa']['estimate']??null;
        if($pickup&&empty($route['saCollection'])&&empty($dates[3]))
            echo '<div class="mt-customer-eta"><small>Estimated collection in South Africa</small><strong>'.h(mt_display(substr($pickup,0,10)).' · '.substr($pickup,11,5)).' CAT</strong></div>';
        if($batch&&!isset($p['dates'])&&empty($dates[4])){
            $eta=empty($dates[1])?'departure':(empty($dates[2])?'sa':'na');
            echo '<div class="mt-customer-eta"><small>'.['departure'=>'Expected dispatch','sa'=>'Expected in South Africa','na'=>'Expected in Namibia'][$eta].'</small><strong>'.h(mt_display(substr($batch[$eta],0,10))).'</strong></div>';
        }
        echo '</section>';
    }
    return true;
}
?>
