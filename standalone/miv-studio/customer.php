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
    $add=function(array &$events,$title,$time){
        if($time)$events[]=['title'=>$title,'day'=>substr($time,0,10),'clock'=>substr($time,11,5)];
    };
    $cards=[];
    foreach($job['parcels'] as $n=>$p){
        // A held parcel follows its own dates, even while assigned to a batch.
        $batch=isset($p['dates'])?null:($batches[$p['batch']]??null);
        $route=$batch??$p;
        $dates=$route['dates']??[];
        $events=$items=$estimates=[];
        foreach($p['qty'] as $k=>$qty){
            if($qty>0&&isset($i['items'][$k]['name']))$items[]=[$qty,$i['items'][$k]['name']];
        }
        $add($events,'Received at China warehouse',$p['at']);
        foreach($labels as $k=>$label){
            $add($events,$label,$dates[$k]??null);
            if($k===2){
                foreach(['warehouse_sa','still_warehouse_sa','awaiting_collection_sa'] as $key)
                    $add($events,mt_label($key),$route['saEvents'][$key]['at']??null);
                $add($events,'Collected in South Africa',$route['saCollection']??null);
            }
        }
        $done=!empty($p['handover']['at']);
        if($done)$add($events,$p['handover']['type']==='Collected'?'Collected':'Delivered',$p['handover']['at']);
        $pickup=$route['saEvents']['awaiting_collection_sa']['estimate']??null;
        if(!$done&&$pickup&&empty($route['saCollection'])&&empty($dates[3]))
            $estimates['Estimated collection in South Africa']=$pickup;
        if(!$done&&$batch&&empty($dates[4])){
            $eta=empty($dates[1])?'departure':(empty($dates[2])?'sa':'na');
            $label=['departure'=>'Expected dispatch','sa'=>'Expected in South Africa','na'=>'Expected in Namibia'][$eta];
            $estimates[$label]=$batch[$eta];
        }
        $cards[]=['number'=>$n+1,'status'=>end($events)['title'],'items'=>$items,'estimates'=>$estimates,
            'ready'=>!$done&&!empty($dates[6]),'done'=>$done,'events'=>array_reverse($events)];
    }
    mt_customer_parcels($cards);
    $order=[];
    $add($order,'Order placed',$job['ordered']);
    $add($order,'Payment confirmed',$t['paid_on']);
    echo '<section class="miv-card studioHistory parcel-order"><h2>Order history</h2>';
    mt_customer_events($order);
    echo '</section>';
    return true;
}
?>
