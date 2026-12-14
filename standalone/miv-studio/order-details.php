<?php
// These fields are for the signed-in planner only. Keep the original orders
// array for older clients and reference its snapshots without copying them.
function studio_order_details(array $orders,int $owner): array {
    $payments=[];
    foreach(mt_rows('SELECT p.order_id,p.component,p.payment_method,p.amount,p.paid_at,p.note
        FROM miv_shipping_payments p JOIN miv_shipping_orders o ON o.id=p.order_id
        WHERE o.created_by=? ORDER BY p.paid_at DESC,p.id DESC',[$owner]) as $p){
        $payments[$p['order_id']][]=$p;
    }
    foreach($orders as $index=>&$row){
        unset($row['quote_json']);
        $row['snapshot']=$index;
        $row['payments']=$payments[$row['id']]??[];
    }
    return $orders;
}

function studio_receiving(array $invoice): array {
    $summary=mt_receiving_summary($invoice);
    $lines=[];
    foreach($summary['lines'] as $line){
        $lines[]=['key'=>$line['key'],'name'=>$line['name'],'qty'=>$line['qty'],'received'=>$line['received'],'allocated'=>$line['allocated'],
            'receipts'=>array_map(fn($r)=>['qty'=>$r['qty'],'day'=>$r['received_on'],'note'=>$r['note']],mt_active_receipts($line))];
    }
    return ['dispatch'=>mt_dispatch_state($invoice,$summary),'lines'=>$lines,'review'=>$summary['review'],'received'=>$summary['received']];
}

function studio_parcel_details(int $id): array {
    $contents=array_map(fn($a)=>['key'=>$a['line_key'],'name'=>$a['item_name'],'qty'=>(int)$a['qty']],mt_allocations($id));
    $notes=[];$removed=[];
    foreach(mt_events($id) as $event){
        if($event['kind']==='retract'){$removed[$event['stage']]=true;continue;}
        if($event['kind']==='stage'&&isset($removed[$event['stage']]))continue;
        if($event['note']!=='')$notes[]=['day'=>$event['day'],'note'=>$event['note']];
    }
    $photos=mt_table('miv_tracking_images')?mt_rows('SELECT f.id,e.day FROM miv_tracking_images f
        JOIN miv_tracking_events e ON e.id=f.event_id WHERE e.parcel_id=? ORDER BY f.id DESC',[$id]):[];
    return compact('contents','notes','photos');
}
