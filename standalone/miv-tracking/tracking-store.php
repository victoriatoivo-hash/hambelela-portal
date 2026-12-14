<?php
declare(strict_types=1);
if(!defined('BASE_PATH')){http_response_code(404);exit;}
function mt_schema(): void {
 db()->exec("CREATE TABLE IF NOT EXISTS miv_tracking(invoice_id INTEGER PRIMARY KEY REFERENCES miv_invoices(id),owner_id INTEGER NOT NULL,secret TEXT NOT NULL UNIQUE,paid_on TEXT,paid_cents INTEGER,version INTEGER NOT NULL DEFAULT 1,updated TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS miv_tracking_parcels(id INTEGER PRIMARY KEY AUTOINCREMENT,invoice_id INTEGER NOT NULL REFERENCES miv_tracking(invoice_id),label TEXT NOT NULL,stage TEXT NOT NULL,ship_on TEXT,eta_sa TEXT,eta_na TEXT,delay TEXT,version INTEGER NOT NULL DEFAULT 1,updated TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS miv_tracking_events(id INTEGER PRIMARY KEY AUTOINCREMENT,parcel_id INTEGER NOT NULL REFERENCES miv_tracking_parcels(id),kind TEXT NOT NULL,stage TEXT NOT NULL,day TEXT NOT NULL,note TEXT NOT NULL,before_json TEXT NOT NULL,after_json TEXT NOT NULL,updated TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS miv_tracking_images(id INTEGER PRIMARY KEY AUTOINCREMENT,event_id INTEGER NOT NULL REFERENCES miv_tracking_events(id),content BLOB NOT NULL);
 CREATE TABLE IF NOT EXISTS miv_tracking_payments(id INTEGER PRIMARY KEY AUTOINCREMENT,invoice_id INTEGER NOT NULL,paid_on TEXT NOT NULL,cents INTEGER NOT NULL,note TEXT NOT NULL,updated TEXT NOT NULL);
 CREATE INDEX IF NOT EXISTS mt_parcel_idx ON miv_tracking_parcels(invoice_id);CREATE INDEX IF NOT EXISTS mt_event_idx ON miv_tracking_events(parcel_id);
 CREATE TABLE IF NOT EXISTS miv_tracking_item_receipts(id INTEGER PRIMARY KEY AUTOINCREMENT,invoice_id INTEGER NOT NULL REFERENCES miv_tracking(invoice_id),line_key TEXT NOT NULL,item_name TEXT NOT NULL,invoice_qty INTEGER NOT NULL,qty INTEGER NOT NULL CHECK(qty<>0),received_on TEXT NOT NULL,updated TEXT NOT NULL,reverses INTEGER UNIQUE REFERENCES miv_tracking_item_receipts(id),note TEXT NOT NULL DEFAULT '');
 CREATE INDEX IF NOT EXISTS mt_receipts_invoice ON miv_tracking_item_receipts(invoice_id,line_key);
 CREATE TABLE IF NOT EXISTS miv_tracking_receipt_date_audit(id INTEGER PRIMARY KEY AUTOINCREMENT,receipt_id INTEGER NOT NULL REFERENCES miv_tracking_item_receipts(id),old_day TEXT NOT NULL,new_day TEXT NOT NULL,reason TEXT NOT NULL,updated TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS miv_tracking_warehouse_photos(id INTEGER PRIMARY KEY AUTOINCREMENT,invoice_id INTEGER NOT NULL REFERENCES miv_tracking(invoice_id),receipt_id INTEGER NOT NULL DEFAULT 0,day TEXT NOT NULL,content BLOB NOT NULL,digest TEXT NOT NULL,visible INTEGER NOT NULL DEFAULT 1,created TEXT NOT NULL,withdrawn TEXT,UNIQUE(invoice_id,receipt_id,day,digest));
 CREATE INDEX IF NOT EXISTS mt_warehouse_invoice_idx ON miv_tracking_warehouse_photos(invoice_id,visible);
 CREATE TABLE IF NOT EXISTS miv_tracking_item_allocations(parcel_id INTEGER NOT NULL REFERENCES miv_tracking_parcels(id),line_key TEXT NOT NULL,item_name TEXT NOT NULL,qty INTEGER NOT NULL CHECK(qty>0),PRIMARY KEY(parcel_id,line_key));");
}
function mt_stages(): array{return ['awaiting'=>'Awaiting payment confirmation','paid'=>'Payment received','ordered'=>'Order placed','scheduled'=>'Shipping scheduled','shipped'=>'Shipped from China','transit_sa'=>'In transit to South Africa','arrived_sa'=>'Arrived in South Africa',
 'warehouse_sa'=>'At warehouse · South Africa','still_warehouse_sa'=>'Still at warehouse · South Africa','awaiting_collection_sa'=>'Awaiting collection · South Africa',
 'collected_sa'=>'Collected in South Africa','transit_na'=>'In transit to Namibia','border'=>'At border / NamRA customs','cleared'=>'Customs cleared','transit_depot'=>'In transit to depot','depot_collection'=>'Depot collection in progress','ready'=>'Arrived · Contact MIV Shipping','completed'=>'Handed over to customer'];}
// Pickup estimates are local wall times in CAT. Never use a forecast as a
// confirmed collection, or carry it forward after the parcel leaves SA.
function mt_sa_warehouse(string $stage): bool{
 return in_array($stage,['warehouse_sa','still_warehouse_sa','awaiting_collection_sa'],true);
}
function mt_pickup_time($value,string $actual): string{
 if(!is_string($value)||!preg_match('/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/D',$value))
  throw new InvalidArgumentException('Enter the estimated South Africa collection date and time.');
 mt_date(substr($value,0,10),true);
 if($value<$actual)throw new InvalidArgumentException('Estimated collection cannot precede the warehouse update.');
 return $value;
}
function mt_pickup_eta(array $p): ?string{
 if($p['stage']!=='awaiting_collection_sa')return null;
 foreach(mt_events((int)$p['id']) as $e){
  if($e['stage']!==$p['stage']||!in_array($e['kind'],['pickup_eta','stage'],true))continue;
  return json_decode($e['after_json'],true)['pickup_eta']??null;
 }
 return null;
}
function mt_edit_pickup(array $i,array $t,array $in): void{
 $p=mt_row('SELECT * FROM miv_tracking_parcels WHERE invoice_id=? AND id=?',[$i['id'],(int)($in['parcel_id']??0)]);
 if(!$p||!mt_paid($i,$t)||(string)$p['version']!==(string)($in['version']??''))throw new InvalidArgumentException('Reload the parcel before changing the estimate.');
 if($p['stage']!=='awaiting_collection_sa')throw new InvalidArgumentException('This parcel is not awaiting collection in South Africa.');
 [$day,$clock]=mt_stage_times($p)[$p['stage']];
 $old=mt_pickup_eta($p);
 $new=mt_pickup_time($in['pickup_eta']??'', $day.'T'.($clock?:'00:00'));
 if($old===$new)throw new InvalidArgumentException('Enter a different collection estimate.');
 mt_exec("INSERT INTO miv_tracking_events(parcel_id,kind,stage,day,note,before_json,after_json,updated) VALUES(?,'pickup_eta',?,?,'',?,?,?)",
  [$p['id'],$p['stage'],date('Y-m-d'),json_encode(['pickup_eta'=>$old]),json_encode(['pickup_eta'=>$new]),mt_now()]);
 mt_exec('UPDATE miv_tracking_parcels SET version=version+1,updated=? WHERE id=?',[mt_now(),$p['id']]);
}
function mt_label(string $s): string{return mt_stages()[$s]??'Shipment update';}
function mt_now(): string{return gmdate('c');}
function mt_table(string $s): bool{$q=db()->prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?");$q->execute([$s]);return (bool)$q->fetchColumn();}
function mt_row(string $sql,array $args=[]): ?array{$s=db()->prepare($sql);$s->execute($args);return $s->fetch()?:null;}
function mt_rows(string $sql,array $args=[]): array{$s=db()->prepare($sql);$s->execute($args);return $s->fetchAll();}
function mt_exec(string $sql,array $args=[]): void{db()->prepare($sql)->execute($args);}
function mt_invoice(int $id,?int $owner=null): ?array{
 if($id<1||!mt_table('miv_invoices'))return null;
 $r=mt_row('SELECT * FROM miv_invoices WHERE id=?'.($owner===null?'':' AND owner_id=?'),$owner===null?[$id]:[$id,$owner]);
 if(!$r)return null;$i=json_decode($r['invoice_json'],true);if(!is_array($i)||!preg_match('/^\d{4}-\d{2}-\d{2}$/D',$i['issued_on']??''))return null;
 $i['id']=(int)$r['id'];$i['owner']=(int)$r['owner_id'];$i['number']='MIV-INV-'.substr($i['issued_on'],0,4).'-'.str_pad((string)$id,6,'0',STR_PAD_LEFT);$i['source_reference']=$r['source_reference']??'';return $i;
}
function mt_tracker(int $id): ?array{return mt_table('miv_tracking')?mt_row('SELECT * FROM miv_tracking WHERE invoice_id=?',[$id]):null;}
function mt_paid(array $i,array $t): bool{return !empty($t['paid_on'])&&(int)($i['total_cents']??0)>0&&(int)$i['total_cents']===(int)$t['paid_cents'];}
function mt_parcels(int $id): array{return mt_rows('SELECT * FROM miv_tracking_parcels WHERE invoice_id=? ORDER BY id',[$id]);}
function mt_events(int $id): array{return mt_rows('SELECT * FROM miv_tracking_events WHERE parcel_id=? ORDER BY id DESC',[$id]);}
function mt_text($v,int $n=600): string{if(!is_string($v)||strlen($v)>$n||!preg_match('//u',$v))throw new InvalidArgumentException('Invalid or overly long text.');return trim($v);}
function mt_date($v,bool $future=false,bool $optional=false): ?string{
 if($optional&&($v===''||$v===null))return null;
 if(!is_string($v)||!preg_match('/^\d{4}-\d{2}-\d{2}$/D',$v))throw new InvalidArgumentException('Choose a valid date.');
 [$y,$m,$d]=array_map('intval',explode('-',$v));if($y<2000||$y>2100||!checkdate($m,$d,$y)||(!$future&&$v>date('Y-m-d')))throw new InvalidArgumentException('Invalid date; actual events cannot be in the future.');return $v;
}
function mt_clock(string $day,$value): ?string{
 if($value===null||$value==='')return null;
 if(!is_string($value)||!preg_match('/^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/D',$value)||$day.' '.$value>date('Y-m-d H:i'))throw new InvalidArgumentException('Enter an actual time in Namibia, up to the current minute.');
 return $value;
}
// A date-only amendment invalidates a time recorded for a different day.
function mt_stage_times(array $p): array{
 $times=[];
 foreach(array_reverse(mt_events((int)$p['id'])) as $e){
  $a=json_decode($e['after_json'],true);
  if($e['kind']==='retract')unset($times[$e['stage']]);
  if($e['kind']==='stage')$times[$e['stage']]=[$e['day'],$a['actual_time']??null];
  if($e['kind']==='history')foreach(($a['milestones']??[]) as $stage=>$day){
   if(isset($a['times'][$stage])||($times[$stage][0]??null)!==$day)$times[$stage]=[$day,$a['times'][$stage]??null];
  }
 }
 return $times;
}
function mt_check_sequence(array $times): void{
 $lastDay='';$lastClock='';
 foreach(mt_stages() as $stage=>$label){
  if(!isset($times[$stage])||$stage==='scheduled')continue;
  [$day,$clock]=$times[$stage];
  if($day<$lastDay||($day===$lastDay&&$clock!==null&&$clock<$lastClock))throw new InvalidArgumentException('The actual time must follow the preceding confirmed stage.');
  if($day!==$lastDay)$lastClock='';
  $lastDay=$day;if($clock!==null)$lastClock=$clock;
 }
}
// Corrections are append-only. Remove one event from the effective timeline,
// preserving its original value, the reason and all unrelated parcel data.
function mt_retract_stage(array $i,array $t,array $in): void{
 $p=mt_row('SELECT * FROM miv_tracking_parcels WHERE invoice_id=? AND id=?',[$i['id'],(int)($in['parcel_id']??0)]);
 if(!$p||!mt_paid($i,$t)||(string)$p['version']!==(string)($in['version']??''))throw new InvalidArgumentException('Reload the parcel before removing an update.');
 $key=mt_text($in['milestone_key']??'',40);$reason=mt_text($in['reason']??'');
 $times=mt_stage_times($p);
 if(!isset($times[$key])||in_array($key,['paid','awaiting'],true)||$reason===''||($in['verified']??'')!=='yes')
  throw new InvalidArgumentException('Confirm the update to remove and enter a reason.');
 if($key==='shipped'&&$p['stage']!=='shipped')throw new InvalidArgumentException('Later transit or arrival records depend on dispatch. Correct those updates first.');
 $before=['stage'=>$p['stage'],'milestone'=>$times[$key]];
 unset($times[$key]);
 $target=$p['stage'];
 if($key===$target){
  $target='paid';
  foreach(mt_stages() as $k=>$label)if(isset($times[$k]))$target=$k;
 }
 if($key==='ordered'&&$p['stage']!=='ordered'&&$p['stage']!=='scheduled')
  throw new InvalidArgumentException('This parcel has later shipment records. Edit the order time or remove the later updates first.');
 if(($in['target']??null)!==$target)throw new InvalidArgumentException('Reload to confirm the current shipment status.');
 $after=['stage'=>$target,'removed'=>$key];
 mt_exec("INSERT INTO miv_tracking_events(parcel_id,kind,stage,day,note,before_json,after_json,updated) VALUES(?,'retract',?,?,?,?,?,?)",
  [$p['id'],$key,date('Y-m-d'),$reason,json_encode($before,JSON_THROW_ON_ERROR),json_encode($after,JSON_THROW_ON_ERROR),mt_now()]);
 mt_exec('UPDATE miv_tracking_parcels SET stage=?,version=version+1,updated=? WHERE id=?',[$target,mt_now(),$p['id']]);
 if($key==='ordered'){
  $summary=mt_receiving_summary($i);
  if($summary['received']&&!mt_first_order($i['id']))throw new InvalidArgumentException('Depot receipts depend on this order. Edit the order time or correct the receipts first.');
  foreach($summary['lines'] as $line)foreach(mt_active_receipts($line) as $e)mt_validate_receipt_day($i,$t,$e['received_on']);
 }
 mt_validate_dispatch_dates($i);
}
function mt_correct_time(array $i,array $t,array $in): void{
 $p=mt_row('SELECT * FROM miv_tracking_parcels WHERE invoice_id=? AND id=?',[$i['id'],(int)($in['parcel_id']??0)]);
 if(!$p||!mt_paid($i,$t)||(string)$p['version']!==(string)($in['version']??''))throw new InvalidArgumentException('Reload the parcel before correcting its time.');
 $stage=$in['milestone_key']??'';$times=mt_stage_times($p);$day=mt_date($in['day']??'');$clock=mt_clock($day,$in['clock']??null);$reason=mt_text($in['reason']??'');
 if(!isset($times[$stage])||$clock===null||$reason===''||$day<$t['paid_on'])throw new InvalidArgumentException('Choose a confirmed stage, actual date and time, and a correction reason.');
 [$oldDay,$oldTime]=$times[$stage];
 if($oldDay===$day&&$oldTime===$clock)throw new InvalidArgumentException('The time is already recorded.');
 if($stage===$p['stage']&&($eta=mt_pickup_eta($p)))mt_pickup_time($eta,$day.'T'.$clock);
 $times[$stage]=[$day,$clock];mt_check_sequence($times);
 $snapshot=fn($d,$c)=>json_encode(['milestones'=>[$stage=>$d],'times'=>[$stage=>$c]],JSON_THROW_ON_ERROR);
 mt_exec("INSERT INTO miv_tracking_events(parcel_id,kind,stage,day,note,before_json,after_json,updated) VALUES(?,'history',?,?,?,?,?,?)",[$p['id'],$p['stage'],date('Y-m-d'),$reason,$snapshot($oldDay,$oldTime),$snapshot($day,$clock),mt_now()]);
 mt_exec('UPDATE miv_tracking_parcels SET version=version+1,updated=? WHERE id=?',[mt_now(),$p['id']]);
 foreach(mt_receiving_summary($i)['lines'] as $line)foreach(mt_active_receipts($line) as $e)mt_validate_receipt_day($i,$t,$e['received_on']);
 mt_validate_dispatch_dates($i);
}
function mt_tx(callable $fn): void{db()->exec('BEGIN IMMEDIATE');try{$fn();db()->exec('COMMIT');}catch(Throwable $e){db()->exec('ROLLBACK');throw $e;}}
function mt_linked(array $i): ?string{
 if(!$i['source_reference']||!mt_table('miv_shipping_orders')||!mt_table('miv_shipping_payments'))return null;
 $r=mt_row('SELECT o.total_amount,COALESCE(SUM(p.amount),0) paid,MAX(p.paid_at) paid_on FROM miv_shipping_orders o LEFT JOIN miv_shipping_payments p ON p.order_id=o.id WHERE o.quote_reference=? AND o.created_by=? GROUP BY o.id',[$i['source_reference'],$i['owner']]);
 return $r&&!empty($r['paid_on'])&&(int)round((float)$r['total_amount']*100)===(int)$i['total_cents']&&(int)round((float)$r['paid']*100)===(int)$i['total_cents']?substr($r['paid_on'],0,10):null;
}
function mt_images(array $f): array{
 if(!$f)return [];if(!is_array($f['error']??null)||count($f['error'])>4)throw new InvalidArgumentException('Attach up to four photos.');
 $out=[];foreach($f['error'] as $k=>$e){if($e===UPLOAD_ERR_NO_FILE)continue;$p=$f['tmp_name'][$k]??'';
 if($e!==UPLOAD_ERR_OK||!is_uploaded_file($p)||filesize($p)>5000000)throw new InvalidArgumentException('Each photo must be under 5 MB.');
 $d=@getimagesize($p);if(!$d||!in_array($d['mime'],['image/jpeg','image/png','image/webp'],true)||$d[0]<1||$d[1]<1||$d[0]*$d[1]>12000000)throw new InvalidArgumentException('Choose JPG, PNG or WebP up to 12 megapixels.');
 if(!function_exists('imagecreatefromstring'))throw new InvalidArgumentException('Photo processing requires PHP GD. You can save the update without photos.');
 $src=@imagecreatefromstring(file_get_contents($p));if(!$src)throw new InvalidArgumentException('Invalid photo.');
 $ratio=min(1,1600/max($d[0],$d[1]));$w=max(1,(int)round($d[0]*$ratio));$h=max(1,(int)round($d[1]*$ratio));$dst=imagecreatetruecolor($w,$h);imagefill($dst,0,0,imagecolorallocate($dst,255,255,255));imagecopyresampled($dst,$src,0,0,0,0,$w,$h,$d[0],$d[1]);ob_start();imagejpeg($dst,null,85);$bytes=ob_get_clean();imagedestroy($src);imagedestroy($dst);if(!$bytes||strlen($bytes)>2000000)throw new InvalidArgumentException('Photo is too large.');$out[]=$bytes;
 }return $out;
}
function mt_new_parcel(int $id,bool $paid,string $label=''): int{
 $rows=mt_parcels($id);
 if(count($rows)>=25)throw new InvalidArgumentException('Maximum 25 parcels.');
 $used=array_map('strtolower',array_column($rows,'label'));
 if($label===''){
  $n=count($rows)+1;
  do{$label='Parcel '.$n++;}while(in_array(strtolower($label),$used,true));
 }
 if(in_array(strtolower($label),$used,true))throw new InvalidArgumentException('Use a unique parcel name.');
 mt_exec('INSERT INTO miv_tracking_parcels(invoice_id,label,stage,updated) VALUES(?,?,?,?)',[$id,$label,$paid?'paid':'awaiting',mt_now()]);
 return (int)db()->lastInsertId();
}

// An allocation on a planned parcel reserves units but is not a dispatch.
function mt_dispatch_state(array $i,array $summary): array{
 $versions=[];$sent=[];$unknown=false;
 foreach(mt_parcels($i['id']) as $p){
  $versions[$p['id']]=$p['version'];
  if(in_array($p['stage'],['awaiting','paid','ordered','scheduled'],true))continue;
  $contents=mt_allocations((int)$p['id']);
  if(!$contents)$unknown=true;
  foreach($contents as $a){
   $key=$a['line_key'];
   if(!isset($summary['lines'][$key]))$unknown=true;
   $sent[$key]=($sent[$key]??0)+(int)$a['qty'];
  }
 }
 $revision=hash('sha256',json_encode([$versions,$summary['lines'],$i['revision']??0],JSON_THROW_ON_ERROR));
 return ['revision'=>$revision,'sent'=>$sent,'unknown'=>$unknown,'pending'=>$unknown||$summary['review']?null:$summary['qty']-array_sum($sent)];
}

// The same snapshot protects the arrival checklist, plans and dispatches.
// An estimate reserves confirmed units only and never creates depot receipts.
function mt_checked_items(array $i,array $t,array $in,bool $historical=false): array{
 if(!mt_paid($i,$t)||!mt_order_started($i['id']))throw new InvalidArgumentException('Confirm payment and record Order placed first.');
 $s=mt_receiving_summary($i);$state=mt_dispatch_state($i,$s);
 if(($in['revision']??null)!==$state['revision'])throw new InvalidArgumentException('Parcel or receipts changed. Reload before saving.');
 if($s['review']||(!$historical&&$state['unknown']))throw new InvalidArgumentException('Review the earlier parcel contents and receipts first.');
 return [$s,$state];
}
function mt_prepare_plan(array $i,array $t,array $in): array{
 [$summary,$state]=mt_checked_items($i,$t,$in);
 $day=mt_date($in['ship_on']??'',true);
 if(!$state['pending'])throw new InvalidArgumentException('There are no items left to ship.');
 $first=mt_first_order($i['id']);
 if($first&&$day<$first)throw new InvalidArgumentException('Expected shipping cannot precede the order date.');
 $parcel=$in['parcel_id']??'';
 if($parcel==='new')$parcel=mt_new_parcel($i['id'],true);
 $p=mt_row('SELECT * FROM miv_tracking_parcels WHERE id=? AND invoice_id=?',[$parcel,$i['id']]);
 if(!$p||!in_array($p['stage'],['paid','ordered','scheduled'],true))throw new InvalidArgumentException('Choose a parcel that has not shipped.');
 $selection=$in['allocation']??[];
 if(!is_array($selection))throw new InvalidArgumentException('Check the selected items.');
 if(!$selection&&mt_allocations((int)$parcel))throw new InvalidArgumentException('Select contents or use Edit dates to keep this parcel as it is.');
 if(!$selection&&$summary['received']===$summary['qty'])throw new InvalidArgumentException('Choose the items planned for this parcel.');
 if($selection){
  mt_save_receiving($i,$t,['action'=>'allocate_items','parcel_id'=>$parcel,'version'=>$p['version'],'allocation'=>$selection]);
  if(!mt_allocations((int)$parcel))throw new InvalidArgumentException('Select at least one unit.');
  $p['version']++;
 }
 $note=mt_text($in['note']??'')?:'Expected shipping date set for '.$day.'.';
 return ['action'=>'update','kind'=>'eta','day'=>date('Y-m-d'),'ship_on'=>$day,'parcel_id'=>$parcel,'version'=>$p['version'],'note'=>$note];
}

// Receipt changes and the actual contents are saved in the same transaction.
// Confirming a previous arrival must leave the original stages and dates intact.
function mt_prepare_dispatch(array $i,array $t,array $in): ?array{
 $id=$i['id'];$correct=$in['action']==='correct_contents';$history=$correct||$in['action']==='confirm_contents';
 [$s,$state]=mt_checked_items($i,$t,$in,$history);
 $selection=$in['allocation']??null;
 if(!is_array($selection)||!$selection)throw new InvalidArgumentException('Select at least one item that shipped.');
 $parcel=$in['parcel_id']??'';
 if(!$history&&$parcel==='new')$parcel=mt_new_parcel($id,true);
 $p=mt_row('SELECT * FROM miv_tracking_parcels WHERE id=? AND invoice_id=?',[$parcel,$id]);
 if(!$p)throw new InvalidArgumentException('Parcel not found.');
 if($history){
  $day=mt_milestone_dates($p)['shipped']??null;
  if(!$day)throw new InvalidArgumentException('Add the actual shipping date under Contents & history first.');
 }else{
  if(!in_array($p['stage'],['paid','ordered','scheduled'],true))throw new InvalidArgumentException('Choose an unshipped parcel.');
  $day=mt_date($in['day']??'');
  if(!mt_clock($day,$in['clock']??null))throw new InvalidArgumentException('Choose the actual shipping time.');
 }
 $own=array_column(mt_allocations((int)$parcel),'qty','line_key');
 $units=0;
 foreach($selection as $key=>$raw){
  if(!isset($s['lines'][$key])||!is_scalar($raw)||!preg_match('/^[1-9]\d{0,5}$/D',(string)$raw))throw new InvalidArgumentException('Select valid items and whole quantities.');
  $line=$s['lines'][$key];$n=(int)$raw;
  $other=$line['allocated']-($own[$key]??0);
  if($n>$line['qty']-$other)throw new InvalidArgumentException('Quantity exceeds the units available for this parcel.');
  $missing=$n+$other-$line['received'];
  if($missing>0){
   $received=mt_date($in['receipt'][$key]??'');
   if($received>$day)throw new InvalidArgumentException('The depot receipt cannot be later than shipment.');
   mt_save_receiving($i,$t,['action'=>'receive_item','line_key'=>$key,'quantity'=>$missing,'received_before'=>$line['received'],'received_on'=>$received]);
  }
  $units+=$n;
 }
 if($history){
  mt_save_receiving($i,$t,['action'=>$correct?'revise_allocation':'historical_allocate','parcel_id'=>$parcel,'version'=>$p['version'],'allocation'=>$selection,
   'verified'=>$in['verified']??'','note'=>$in['note']??'']);
  return null;
 }
 mt_save_receiving($i,$t,['action'=>'allocate_items','parcel_id'=>$parcel,'version'=>$p['version'],'allocation'=>$selection]);
 $note=mt_text($in['note']??'');
 if($note===''){
  $remaining=$state['pending']-$units;
  $note='Dispatched directly from China. '.$units.' shipped, '.$remaining.' still pending.';
 }
 return ['action'=>'update','stage'=>'shipped','parcel_id'=>$parcel,'version'=>$p['version']+1,'day'=>$day,'clock'=>$in['clock'],'note'=>$note];
}
function mt_save(int $id,int $owner,array $in,array $images=[]): void{
 mt_tx(function()use($id,$owner,$in,$images){
 $i=mt_invoice($id,$owner);if(!$i)throw new InvalidArgumentException('Invoice not found.');
 $t=mt_tracker($id);$a=$in['action']??'';
 if($a==='enable'){if($t)return;mt_exec('INSERT INTO miv_tracking(invoice_id,owner_id,secret,updated) VALUES(?,?,?,?)',[$id,$owner,bin2hex(random_bytes(32)),mt_now()]);mt_exec("INSERT INTO miv_tracking_parcels(invoice_id,label,stage,updated) VALUES(?,?,'awaiting',?)",[$id,'Parcel 1',mt_now()]);return;}
 if(!$t||(int)$t['owner_id']!==$owner)throw new InvalidArgumentException('Enable tracking first.');
 if($a==='rotate'){mt_exec('UPDATE miv_tracking SET secret=?,version=version+1,updated=? WHERE invoice_id=?',[bin2hex(random_bytes(32)),mt_now(),$id]);return;}
 if($a==='pay'){
 if(mt_paid($i,$t))throw new InvalidArgumentException('Payment is already confirmed.');
 if((string)($in['version']??'')!==(string)$t['version']||(string)($in['total']??'')!==(string)$i['total_cents']||(int)$i['total_cents']<=0)throw new InvalidArgumentException('Invoice changed. Reload before confirming.');
 $note=mt_text($in['payment_note']??'');
 if(($in['basis']??'')==='linked'){$date=mt_linked($i);if(!$date)throw new InvalidArgumentException('No matching full payment is recorded.');$date=mt_date($date);$note='Matched full order payment. '.$note;}
 else{if(($in['basis']??'')!=='manual'||($in['verified']??'')!=='yes'||$note==='')throw new InvalidArgumentException('Verify full payment and enter its private reference.');$date=mt_date($in['paid_on']??'');}
 mt_exec('UPDATE miv_tracking SET paid_on=?,paid_cents=?,version=version+1,updated=? WHERE invoice_id=?',[$date,$i['total_cents'],mt_now(),$id]);
 mt_exec('INSERT INTO miv_tracking_payments(invoice_id,paid_on,cents,note,updated) VALUES(?,?,?,?,?)',[$id,$date,$i['total_cents'],$note,mt_now()]);
 mt_exec("UPDATE miv_tracking_parcels SET stage='paid',version=version+1,updated=? WHERE invoice_id=? AND stage='awaiting'",[mt_now(),$id]);return;
 }
 if($a==='warehouse_photo'||$a==='warehouse_withdraw'){mt_save_warehouse($i,$t,$in,$images);return;}
 if($a==='pickup_eta'){mt_edit_pickup($i,$t,$in);return;}
 if($a==='retract_stage'){mt_retract_stage($i,$t,$in);return;}
 if($a==='correct_time'){mt_correct_time($i,$t,$in);return;}
 if($a==='amend_history'){mt_amend_history($i,$t,$in);return;}
 if(in_array($a,['receive_item','reverse_item','allocate_items','amend_receipt_date','historical_allocate'],true)){mt_save_receiving($i,$t,$in);return;}
 if($a==='parcel'){mt_new_parcel($id,mt_paid($i,$t),mt_text($in['label']??'',100));return;}
 if($a==='plan_dispatch'){$in=mt_prepare_plan($i,$t,$in);$a='update';}
 if($a==='dispatch'||$a==='confirm_contents'||$a==='correct_contents'){$in=mt_prepare_dispatch($i,$t,$in);if($in===null)return;$a='update';}
 if($a!=='update'||!mt_paid($i,$t))throw new InvalidArgumentException('Confirm full invoice payment before updating shipments.');
 $p=mt_row('SELECT * FROM miv_tracking_parcels WHERE id=? AND invoice_id=?',[(int)($in['parcel_id']??0),$id]);
 if(!$p||(string)($in['version']??'')!==(string)$p['version'])throw new InvalidArgumentException('Parcel changed. Reload before saving.');
 $n=$p;$note=mt_text($in['note']??'');$day=mt_date($in['day']??'');$kind=isset($in['stage'])?'stage':($in['kind']??'');
 if($kind==='stage'){
 $keys=array_keys(mt_stages());$old=array_search($p['stage'],$keys,true);$new=array_search($in['stage'],$keys,true);
 if($new===false||$old===false||$new<2||$new<=$old)throw new InvalidArgumentException('Choose a later shipment stage.');
 // These optional warehouse updates should never force a fictitious stop.
 if($note==='')foreach(array_slice($keys,$old+1,$new-$old-1) as $skipped){
  if(!mt_sa_warehouse($skipped))throw new InvalidArgumentException('Explain any skipped stages.');
 }
 if($old<array_search('shipped',$keys,true)&&$new>=array_search('shipped',$keys,true)){
  $summary=mt_receiving_summary($i);
  if($summary['lines']){
   if($summary['review'])throw new InvalidArgumentException('Review the changed invoice item receipt records before dispatch.');
   $alloc=mt_allocations((int)$p['id']);
   if(!$alloc)throw new InvalidArgumentException('Select the received items and quantities in this parcel before marking it shipped.');
   foreach($alloc as $row){if(!isset($summary['lines'][$row['line_key']]))throw new InvalidArgumentException('Parcel contains a revised invoice line. Review the allocation.');}
   if($summary['complete']<count($summary['lines'])&&$note==='')throw new InvalidArgumentException('Some items are still outstanding. Explain the partial shipment or remaining items in the update.');
  }
 }
 $dates=mt_milestone_dates($p);unset($dates['scheduled']);$last=$dates?max($dates):null;if($day<$t['paid_on']||($last&&$day<$last))throw new InvalidArgumentException('Stage date cannot precede payment or a prior confirmed stage.');
 $n['stage']=$in['stage'];if($n['stage']==='completed')$n['delay']=null;
 }elseif($kind==='delay'){if(!$note||$p['stage']==='completed')throw new InvalidArgumentException('Explain the delay on an active shipment.');$n['delay']=$note;}
 elseif($kind==='resume'){if(!$p['delay']||!$note)throw new InvalidArgumentException('Explain how the delay was resolved.');$n['delay']=null;}
 elseif(!in_array($kind,['eta','photo'],true))throw new InvalidArgumentException('Choose an update type.');
 foreach(['ship_on','eta_sa','eta_na'] as $k)if(array_key_exists($k,$in)){$n[$k]=mt_date($in[$k],true,true);if($p[$k]!==null&&$n[$k]!==$p[$k]&&!$note)throw new InvalidArgumentException('Explain revised or removed expected dates.');}
 if($n['stage']==='scheduled'&&!$n['ship_on'])throw new InvalidArgumentException('Enter an expected shipping date.');
 if($n['eta_sa']&&$n['eta_na']&&$n['eta_na']<$n['eta_sa'])throw new InvalidArgumentException('Namibia ETA cannot precede South Africa ETA.');
 if($kind==='photo'&&!$images)throw new InvalidArgumentException('Attach a photo.');
 $fields=array_flip(['stage','ship_on','eta_sa','eta_na','delay']);$before=array_intersect_key($p,$fields);$after=array_intersect_key($n,$fields);
 if($kind==='stage'&&($clock=mt_clock($day,$in['clock']??null))!==null){
  $times=mt_stage_times($p);$times[$n['stage']]=[$day,$clock];mt_check_sequence($times);$after['actual_time']=$clock;
 }
 if($kind==='stage'&&$n['stage']==='awaiting_collection_sa'){
  $after['pickup_eta']=mt_pickup_time($in['pickup_eta']??'', $day.'T'.($after['actual_time']??'00:00'));
 }
 if($kind==='eta'&&$before===$after&&!$note&&!$images)throw new InvalidArgumentException('Enter a date, note or photo.');
 mt_exec('UPDATE miv_tracking_parcels SET stage=?,ship_on=?,eta_sa=?,eta_na=?,delay=?,version=version+1,updated=? WHERE id=?',[$n['stage'],$n['ship_on'],$n['eta_sa'],$n['eta_na'],$n['delay'],mt_now(),$p['id']]);
 mt_exec('INSERT INTO miv_tracking_events(parcel_id,kind,stage,day,note,before_json,after_json,updated) VALUES(?,?,?,?,?,?,?,?)',[$p['id'],$kind,$n['stage'],$day,$note,json_encode($before,JSON_THROW_ON_ERROR),json_encode($after,JSON_THROW_ON_ERROR),mt_now()]);
 $event=(int)db()->lastInsertId();
 if($kind==='stage')mt_validate_dispatch_dates($i);
 $s=db()->prepare('INSERT INTO miv_tracking_images(event_id,content) VALUES(?,?)');foreach($images as $img){$s->bindValue(1,$event,PDO::PARAM_INT);$s->bindValue(2,$img,PDO::PARAM_LOB);$s->execute();}
 });
}
function mt_lookup(string $number,string $secret): ?array{
 if(!preg_match('/^MIV-INV-\d{4}-(\d{6,10})$/D',$number,$m)||!preg_match('/^[a-f0-9]{64}$/D',$secret))return null;
 $i=mt_invoice((int)$m[1]);$t=mt_tracker((int)$m[1]);return $i&&$t&&$i['number']===$number&&$i['owner']===(int)$t['owner_id']&&hash_equals($t['secret'],$secret)?[$i,$t]:null;
}
function mt_grant(): ?array{
 $g=$_SESSION['miv_tracking_grant']??null;if(!is_array($g)||($g['expires']??0)<time())return null;
 $i=mt_invoice((int)$g['id']);$t=mt_tracker((int)$g['id']);
 if(!$i||!$t||$i['owner']!==(int)$t['owner_id'])return null;
 if(($g['public']??false)===true)return [$i,$t,false];
 return is_string($g['hash']??null)&&hash_equals(hash('sha256',$t['secret']),$g['hash'])?[$i,$t,true]:null;
}
function mt_photo(int $photo,int $invoice): void{$r=mt_row('SELECT f.content FROM miv_tracking_images f JOIN miv_tracking_events e ON e.id=f.event_id JOIN miv_tracking_parcels p ON p.id=e.parcel_id WHERE f.id=? AND p.invoice_id=?',[$photo,$invoice]);if(!$r){http_response_code(404);exit;}header('Content-Type: image/jpeg');header('Content-Length: '.strlen($r['content']));echo $r['content'];exit;}
function mt_display(?string $s): string{return $s?date('j M Y',strtotime($s)):'Not confirmed';}
function mt_updated(string $s): string{return (new DateTimeImmutable($s))->setTimezone(new DateTimeZone('Africa/Windhoek'))->format('j M Y · H:i');}
function mt_history(array $p,string $url,bool $private=true): void{
 foreach(mt_events((int)$p['id']) as $e){$title=['stage'=>mt_label($e['stage']),'retract'=>'Removed update · '.mt_label($e['stage']),'pickup_eta'=>'Estimated collection updated','eta'=>'Expected dates updated','delay'=>'Shipment delayed','resume'=>'Delay resolved','photo'=>'Shipment photos added','history'=>'Historical milestone dates amended','allocation_correction'=>'Parcel contents corrected','allocation'=>'Historical parcel contents confirmed'][$e['kind']]??'Update';echo '<li><strong>'.h($title).'</strong><small>'.h(mt_display($e['day'])).' · Posted '.h(mt_updated($e['updated'])).'</small>';
 $record=json_decode($e['after_json'],true);if(!empty($record['actual_time']))echo '<small>Actual time: '.h($record['actual_time']).' CAT</small>';
 if(!empty($record['pickup_eta']))echo '<small>Estimated collection · '.h(str_replace('T',' ',$record['pickup_eta'])).' CAT</small>';
 if($e['kind']==='history'&&!empty($record['times'])){ $prior=json_decode($e['before_json'],true);foreach($record['times'] as $k=>$v)echo '<small>'.h(mt_label($k)).': '.h(($prior['milestones'][$k]??'').' '.($prior['times'][$k]??'')).' → '.h($record['milestones'][$k].' '.$v).' CAT</small>'; }
 if($private&&$e['note'])echo '<p>'.nl2br(h($e['note'])).'</p>';
 $a=json_decode($e['before_json'],true);$b=json_decode($e['after_json'],true);
 foreach(['ship_on'=>'Expected shipping','eta_sa'=>'South Africa ETA','eta_na'=>'Namibia ETA'] as $k=>$label)if(($a[$k]??null)!==($b[$k]??null))echo '<p>'.h($label).': '.h(mt_display($a[$k]??null)).' → '.h(mt_display($b[$k]??null)).'</p>';
 if($e['kind']==='history')foreach(($b['milestones']??[]) as $k=>$date)if(($a['milestones'][$k]??null)!==$date)echo '<p>'.h(mt_label($k)).': '.h(mt_display($a['milestones'][$k]??null)).' → '.h(mt_display($date)).'</p>';
 if($private)foreach(mt_rows('SELECT id FROM miv_tracking_images WHERE event_id=? ORDER BY id',[$e['id']]) as $f){$u=$url.(int)$f['id'];echo '<a href="'.h($u).'"><img class="mt-photo" loading="lazy" src="'.h($u).'" alt="Shipment photo"></a>';}echo '</li>';
 }
}
function mt_head(string $title): void{echo '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>'.h($title).' · MIV Shipping</title><link rel="stylesheet" href="/assets/css/miv-shipping.css"><link rel="stylesheet" href="/assets/css/miv-tracking.css?v=20261210-planner"></head><body><main class="miv-app mt-page">';}
function mt_foot(): void{echo '</main><script src="/assets/js/miv-tracking.js?v=20261201-receiving2" defer></script></body></html>';}

// Invoice-only lookups expose only the approved, non-identifying shipment summary.
function mt_public_lookup(string $number): ?array{
 if(!preg_match('/^MIV-INV-\d{4}-(\d{6,10})$/D',$number,$m))return null;
 $i=mt_invoice((int)$m[1]);$t=mt_tracker((int)$m[1]);
 return $i&&$t&&$i['number']===$number&&$i['owner']===(int)$t['owner_id']?[$i,$t]:null;
}
function mt_lookup_allowed(): bool{
 // Limit distinct and repeated lookups per source; no raw IP addresses retained.
 $key=hash('sha256',(string)($_SERVER['REMOTE_ADDR']??'unknown'));$now=time();$bucket=intdiv($now,600);
 db()->exec('CREATE TABLE IF NOT EXISTS miv_tracking_lookup_limits (source_hash TEXT NOT NULL,bucket INTEGER NOT NULL,attempts INTEGER NOT NULL,PRIMARY KEY(source_hash,bucket))');
 $allowed=false;mt_tx(function()use($key,$bucket,&$allowed){
  mt_exec('DELETE FROM miv_tracking_lookup_limits WHERE bucket<?',[$bucket-2]);
  $r=mt_row('SELECT attempts FROM miv_tracking_lookup_limits WHERE source_hash=? AND bucket=?',[$key,$bucket]);
  if((int)($r['attempts']??0)>=30)return;
  mt_exec('INSERT INTO miv_tracking_lookup_limits(source_hash,bucket,attempts) VALUES(?,?,1) ON CONFLICT(source_hash,bucket) DO UPDATE SET attempts=attempts+1',[$key,$bucket]);$allowed=true;
 });return $allowed;
}
// Names and quantities are copied from issued invoice lines, never retyped.
function mt_invoice_lines(array $i): array{
 $out=[];$seen=[];
 foreach(($i['items']??[]) as $line){
  if(!is_array($line)||!is_string($line['name']??null)||trim($line['name'])===''||!is_numeric($line['quantity']??null))continue;
  $n=(int)$line['quantity'];if($n<1||$n>100000||(float)$n!==(float)$line['quantity'])continue;
  $base=hash('sha256',json_encode([$line['name'],$n],JSON_THROW_ON_ERROR));$seen[$base]=($seen[$base]??0)+1;$k=hash('sha256',$base.':'.$seen[$base]);
  $out[$k]=['key'=>$k,'name'=>$line['name'],'qty'=>$n,'received'=>0,'allocated'=>0,'events'=>[],'line'=>count($out)+1];
 }return $out;
}
function mt_allocations(int $parcel): array{return mt_table('miv_tracking_item_allocations')?mt_rows('SELECT * FROM miv_tracking_item_allocations WHERE parcel_id=? ORDER BY line_key',[$parcel]):[];}
function mt_receiving_summary(array $i): array{
 $lines=mt_invoice_lines($i);$old=[];$review=false;$complete=0;$received=0;$qty=0;
 if(mt_table('miv_tracking_item_receipts')){
  foreach(mt_rows('SELECT * FROM miv_tracking_item_receipts WHERE invoice_id=? ORDER BY id',[$i['id']]) as $e){
   $k=$e['line_key'];if(isset($lines[$k])){$lines[$k]['received']+=(int)$e['qty'];$lines[$k]['events'][]=$e;}
   else{if(!isset($old[$k]))$old[$k]=['key'=>$k,'name'=>$e['item_name'],'qty'=>(int)$e['invoice_qty'],'received'=>0,'allocated'=>0,'events'=>[]];$old[$k]['received']+=(int)$e['qty'];$old[$k]['events'][]=$e;}
  }
 }
 if(mt_table('miv_tracking_item_allocations')){
  foreach(mt_rows('SELECT a.line_key,SUM(a.qty) AS qty FROM miv_tracking_item_allocations a JOIN miv_tracking_parcels p ON p.id=a.parcel_id WHERE p.invoice_id=? GROUP BY a.line_key',[$i['id']]) as $a){
   if(isset($lines[$a['line_key']]))$lines[$a['line_key']]['allocated']=(int)$a['qty'];else $review=true;
  }
 }
 foreach($lines as $l){$qty+=$l['qty'];$received+=$l['received'];if($l['received']===$l['qty'])$complete++;if($l['received']<0||$l['received']>$l['qty']||$l['allocated']>$l['received'])$review=true;}
 foreach($old as $l)if($l['received']!==0)$review=true;
 return ['lines'=>$lines,'old'=>$old,'review'=>$review,'complete'=>$complete,'received'=>$received,'qty'=>$qty];
}
function mt_order_started(int $id): bool{
 $keys=array_keys(mt_stages());foreach(mt_parcels($id) as $p){$n=array_search($p['stage'],$keys,true);if($n!==false&&$n>=2)return true;}return false;
}
function mt_save_receiving(array $i,array $t,array $in): void{
 if(!mt_paid($i,$t)||!mt_order_started($i['id']))throw new InvalidArgumentException('Confirm payment and record Order placed first.');
 $s=mt_receiving_summary($i);$a=$in['action']??'';
 $correct=$a==='revise_allocation';
 if($a==='allocate_items'||$a==='historical_allocate'||$correct){
  $p=mt_row('SELECT * FROM miv_tracking_parcels WHERE id=? AND invoice_id=?',[(int)($in['parcel_id']??0),$i['id']]);
  if(!$p||(string)($in['version']??'')!==(string)$p['version'])throw new InvalidArgumentException('Parcel changed. Reload before saving.');
  $historical=$correct||$a==='historical_allocate';$existingRows=mt_allocations((int)$p['id']);
  if($historical){
   $keys=array_keys(mt_stages());$pos=array_search($p['stage'],$keys,true);
   if($pos===false||$pos<array_search('shipped',$keys,true)||($correct?!$existingRows:(bool)$existingRows)||($in['verified']??'')!=='yes'||!mt_text($in['note']??''))throw new InvalidArgumentException($correct?'Confirm the corrected items and enter a reason.':'Historical contents can only be recorded once for a previously dispatched parcel with no allocations. Confirm the actual contents and enter a reason.');
   if(empty(mt_milestone_dates($p)['shipped']))throw new InvalidArgumentException('Record the actual shipping date first.');
  }elseif(!in_array($p['stage'],['paid','ordered','scheduled'],true))throw new InvalidArgumentException('Dispatched parcel contents cannot be changed.');
  if($s['review'])throw new InvalidArgumentException('Review unmatched or over-allocated invoice lines first.');
  $submitted=$in['allocation']??null;if(!is_array($submitted))throw new InvalidArgumentException('Choose parcel contents.');
  $existing=[];foreach(mt_allocations((int)$p['id']) as $x)$existing[$x['line_key']]=(int)$x['qty'];$new=[];
  foreach($submitted as $key=>$raw){
   if(!isset($s['lines'][$key])||!is_scalar($raw)||!preg_match('/^(?:0|[1-9]\d{0,5})$/D',(string)$raw))throw new InvalidArgumentException('Invalid parcel item or quantity.');
   $n=(int)$raw;$line=$s['lines'][$key];$max=$line['received']-$line['allocated']+($existing[$key]??0);
   if($n>$max)throw new InvalidArgumentException('Parcel quantity exceeds confirmed, unallocated depot receipts.');
   if($n)$new[$key]=$n;
  }
  if($correct&&$existing==$new)throw new InvalidArgumentException('Select the corrected items or quantities.');
  mt_exec('DELETE FROM miv_tracking_item_allocations WHERE parcel_id=?',[$p['id']]);
  foreach($new as $key=>$n)mt_exec('INSERT INTO miv_tracking_item_allocations(parcel_id,line_key,item_name,qty) VALUES(?,?,?,?)',[$p['id'],$key,$s['lines'][$key]['name'],$n]);
  if($historical){
   if(!$new)throw new InvalidArgumentException('Select at least one confirmed item.');
   mt_validate_dispatch_dates($i);
   mt_exec('INSERT INTO miv_tracking_events(parcel_id,kind,stage,day,note,before_json,after_json,updated) VALUES(?,?,?,?,?,?,?,?)',[$p['id'],$correct?'allocation_correction':'allocation',$p['stage'],date('Y-m-d'),mt_text($in['note']??''),json_encode(['allocation'=>$existing],JSON_THROW_ON_ERROR),json_encode(['allocation'=>$new],JSON_THROW_ON_ERROR),mt_now()]);
  }
  mt_exec('UPDATE miv_tracking_parcels SET version=version+1,updated=? WHERE id=?',[mt_now(),$p['id']]);return;
 }
 $day=mt_date($in['received_on']??'');$note=mt_text($in['note']??'');
 if($a==='amend_receipt_date'){
  $r=mt_row('SELECT * FROM miv_tracking_item_receipts WHERE id=? AND invoice_id=? AND qty>0',[(int)($in['receipt_id']??0),$i['id']]);
  if(!$r||mt_row('SELECT id FROM miv_tracking_item_receipts WHERE reverses=?',[$r['id']]))throw new InvalidArgumentException('Receipt is unavailable or reversed.');
  if(!$note||($in['previous_day']??'')!==$r['received_on']||$day===$r['received_on'])throw new InvalidArgumentException('Enter a different actual date and a reason. Reload if the receipt changed.');
  mt_validate_receipt_day($i,$t,$day);
  mt_exec('INSERT INTO miv_tracking_receipt_date_audit(receipt_id,old_day,new_day,reason,updated) VALUES(?,?,?,?,?)',[$r['id'],$r['received_on'],$day,$note,mt_now()]);
  mt_exec('UPDATE miv_tracking_item_receipts SET received_on=?,updated=? WHERE id=?',[$day,mt_now(),$r['id']]);
  mt_validate_dispatch_dates($i);return;
 }
 if($a==='reverse_item'){
  $r=mt_row('SELECT * FROM miv_tracking_item_receipts WHERE id=? AND invoice_id=? AND qty>0',[(int)($in['receipt_id']??0),$i['id']]);
  if(!$r||mt_row('SELECT id FROM miv_tracking_item_receipts WHERE reverses=?',[$r['id']]))throw new InvalidArgumentException('Receipt already corrected or unavailable.');
  if(!$note||$day<$r['received_on'])throw new InvalidArgumentException('Provide a correction reason and valid date.');
  $l=$s['lines'][$r['line_key']]??$s['old'][$r['line_key']]??null;
  $allocated=mt_row('SELECT COALESCE(SUM(a.qty),0) AS qty FROM miv_tracking_item_allocations a JOIN miv_tracking_parcels p ON p.id=a.parcel_id WHERE p.invoice_id=? AND a.line_key=?',[$i['id'],$r['line_key']]);
  if(!$l||$l['received']-(int)$r['qty']<(int)$allocated['qty'])throw new InvalidArgumentException('Remove the unshipped parcel allocation before correcting this receipt. Dispatched contents must remain intact.');
  mt_exec('INSERT INTO miv_tracking_item_receipts(invoice_id,line_key,item_name,invoice_qty,qty,received_on,updated,reverses,note) VALUES(?,?,?,?,?,?,?,?,?)',[$i['id'],$r['line_key'],$r['item_name'],$r['invoice_qty'],-(int)$r['qty'],$day,mt_now(),$r['id'],$note]);return;
 }
 $k=$in['line_key']??'';$raw=$in['quantity']??'';
 if(!is_string($k)||!isset($s['lines'][$k])||$s['review'])throw new InvalidArgumentException('Invoice item list changed. Review the receipt records first.');
 $l=$s['lines'][$k];if(!is_scalar($raw)||!preg_match('/^[1-9]\d{0,5}$/D',(string)$raw))throw new InvalidArgumentException('Enter a positive whole-number quantity.');
 if((string)($in['received_before']??'')!==(string)$l['received'])throw new InvalidArgumentException('Item changed. Reload before recording another receipt.');
 $n=(int)$raw;if($n>$l['qty']-$l['received'])throw new InvalidArgumentException('Quantity exceeds the outstanding invoice quantity.');
 mt_validate_receipt_day($i,$t,$day);
 mt_exec('INSERT INTO miv_tracking_item_receipts(invoice_id,line_key,item_name,invoice_qty,qty,received_on,updated,note) VALUES(?,?,?,?,?,?,?,?)',[$i['id'],$k,$l['name'],$l['qty'],$n,$day,mt_now(),$note]);
}
function mt_receipt_history(array $l,bool $owner,bool $private,int $invoice): void{
 $reversed=[];foreach($l['events'] as $e)if($e['reverses']!==null)$reversed[(int)$e['reverses']]=true;
 if(!$l['events'])return;echo '<ul class="mt-receipt-history">';
 foreach($l['events'] as $e){$positive=(int)$e['qty']>0;
 echo '<li><strong>'.h($positive?'Received '.(int)$e['qty'].' unit(s)':'Receipt corrected: '.abs((int)$e['qty']).' unit(s) removed').'</strong> · '.h(mt_display($e['received_on']));
 if(isset($reversed[(int)$e['id']]))echo ' (corrected)';
 if($private&&$e['note'])echo '<p>'.nl2br(h($e['note'])).'</p>';
 if($owner&&$positive&&!isset($reversed[(int)$e['id']])){
 echo '<details><summary>Amend receipt date</summary><form method="post"><input type="hidden" name="csrf" value="'.h(csrf()).'"><input type="hidden" name="invoice_id" value="'.$invoice.'"><input type="hidden" name="action" value="amend_receipt_date"><input type="hidden" name="receipt_id" value="'.(int)$e['id'].'"><input type="hidden" name="previous_day" value="'.h($e['received_on']).'"><label>Actual depot receipt date<input type="date" name="received_on" value="'.h($e['received_on']).'" max="'.date('Y-m-d').'" required></label><label>Reason for change<input name="note" maxlength="600" required></label><button class="miv-btn miv-btn-secondary">Save receipt date</button></form></details>';
 if(mt_table('miv_tracking_receipt_date_audit'))foreach(mt_rows('SELECT * FROM miv_tracking_receipt_date_audit WHERE receipt_id=? ORDER BY id',[$e['id']]) as $change)echo '<p class="mt-muted">Date amended: '.h(mt_display($change['old_day'])).' → '.h(mt_display($change['new_day'])).' · '.h($change['reason']).'</p>';
 echo '<details><summary>Reverse incorrect quantity</summary><form method="post"><input type="hidden" name="csrf" value="'.h(csrf()).'"><input type="hidden" name="invoice_id" value="'.$invoice.'"><input type="hidden" name="action" value="reverse_item"><input type="hidden" name="receipt_id" value="'.(int)$e['id'].'"><label>Correction date<input type="date" name="received_on" value="'.date('Y-m-d').'" max="'.date('Y-m-d').'" required></label><label>Reason<input name="note" maxlength="600" required></label><button class="miv-btn miv-btn-secondary">Confirm correction</button></form></details>';
 }echo '</li>';
 }echo '</ul>';
}
function mt_render_receiving(array $i,array $t,bool $owner,bool $private=true): void{
 $s=mt_receiving_summary($i);if(!$s['lines']&&!$s['old'])return;$started=mt_order_started($i['id']);$can=$owner&&$started&&mt_paid($i,$t);
 echo '<section class="miv-card mt-receiving" id="china-receiving"><small>CHINA DEPOT · ITEM RECEIVING</small><h2>'.($started?'Order placed · depot receiving':'Invoice items').'</h2><p>Individual items may reach the China depot on different dates. Receipt does not mean an item has been shipped.</p>';
 if(!$started){echo '<p class="mt-alert">Awaiting order placement confirmation.</p></section>';return;}
 $count=count($s['lines']);$pct=$s['qty']?max(0,min(100,round($s['received']*100/$s['qty']))):0;
 echo '<div class="mt-receive-progress"><strong>'.$s['complete'].' of '.$count.' invoice lines fully received</strong><span>'.$s['received'].' of '.$s['qty'].' units confirmed</span><progress max="100" value="'.$pct.'"></progress></div>';
 if($s['review'])echo '<p class="mt-alert mt-error">Invoice items changed. MIV is reviewing the receipt and parcel records.</p>';
 foreach($s['lines'] as $l){$remaining=max(0,$l['qty']-$l['received']);$state=$remaining===0?'Received at China depot':($l['received']>0?'Partially received':'Awaiting depot confirmation');
 echo '<div class="mt-receive-line"><div class="mt-receive-title"><div><strong>'.h($l['name']).'</strong><small>Line '.$l['line'].' · '.$l['received'].' of '.$l['qty'].' received · '.$remaining.' outstanding</small></div><span class="mt-receive-status '.($remaining===0?'is-received':($l['received']?'is-partial':'')).'">'.h($state).'</span></div>';
 mt_receipt_history($l,$can,$private,$i['id']);
 if($can&&!$s['review']&&$remaining>0)echo '<form method="post" class="mt-receive-form"><input type="hidden" name="csrf" value="'.h(csrf()).'"><input type="hidden" name="invoice_id" value="'.$i['id'].'"><input type="hidden" name="action" value="receive_item"><input type="hidden" name="line_key" value="'.h($l['key']).'"><input type="hidden" name="received_before" value="'.$l['received'].'"><div class="mt-grid"><label>Quantity received<input type="number" name="quantity" min="1" max="'.$remaining.'" step="1" value="'.$remaining.'" required></label><label>Depot receipt date<input type="date" name="received_on" value="'.date('Y-m-d').'" max="'.date('Y-m-d').'" required></label></div><label>Private-link update (optional)<input name="note" maxlength="600"></label><button class="miv-btn miv-btn-primary">Confirm received at China depot</button></form>';
 echo '</div>';
 }
 if($owner&&$s['old']){echo '<details><summary>Historical receipts for revised invoice lines</summary>';foreach($s['old'] as $l){echo '<div class="mt-receive-line"><strong>'.h($l['name']).'</strong>';mt_receipt_history($l,$can,true,$i['id']);echo '</div>';}echo '</details>';}
 if(!$s['review'])echo '<p class="mt-alert">'.($count&&$s['complete']===$count?'All invoice items confirmed at the China depot. Shipment arrangements are tracked separately.':'Some invoice items are still outstanding. Received items may be consolidated or shipped separately.').'</p>';
 echo '</section>';
}
function mt_render_allocations(array $i,array $p,bool $owner,bool $paid): void{
 $s=mt_receiving_summary($i);if(!$s['lines'])return;$alloc=mt_allocations((int)$p['id']);$current=[];foreach($alloc as $a)$current[$a['line_key']]=(int)$a['qty'];
 echo '<div class="mt-parcel-items"><h3>Items in this parcel</h3>';
 if($alloc){echo '<ul>';foreach($alloc as $a)echo '<li>'.h($a['item_name']).' · '.(int)$a['qty'].' unit(s)</li>';echo '</ul>';}
 else echo '<p>Parcel contents have not been confirmed. No individual item is marked as shipped by this parcel.</p>';
 $historical=!$alloc&&array_search($p['stage'],array_keys(mt_stages()),true)>=array_search('shipped',array_keys(mt_stages()),true)&&!empty(mt_milestone_dates($p)['shipped']);
 if($owner&&$paid&&mt_order_started($i['id'])&&!$s['review']&&(in_array($p['stage'],['paid','ordered','scheduled'],true)||$historical)){
 echo '<form method="post"><input type="hidden" name="csrf" value="'.h(csrf()).'"><input type="hidden" name="invoice_id" value="'.$i['id'].'"><input type="hidden" name="action" value="'.($historical?'historical_allocate':'allocate_items').'"><input type="hidden" name="parcel_id" value="'.$p['id'].'"><input type="hidden" name="version" value="'.$p['version'].'"><p>Select only confirmed depot receipts being sent in this parcel. Save before marking shipped.</p>';
 foreach($s['lines'] as $k=>$l){$max=$l['received']-$l['allocated']+($current[$k]??0);echo '<label>'.h($l['name']).' (up to '.$max.' available)<input type="number" name="allocation['.h($k).']" min="0" max="'.$max.'" step="1" value="'.($current[$k]??0).'" required></label>';}
 if($historical)echo '<label>Reason for historical entry<input name="note" maxlength="600" required></label><label class="mt-check"><input type="checkbox" name="verified" value="yes" required> I confirm these items were actually dispatched in this parcel.</label>';
 echo '<button class="miv-btn miv-btn-secondary">'.($historical?'Confirm historical parcel contents':'Save parcel contents').'</button></form>';
 }echo '</div>';
}


// Milestone dates are a projection of immutable stage events plus audited amendments.
// No date is inferred from the time a record was created or from a later stage.
function mt_milestone_dates(array $p): array{
 return array_map(fn($when)=>$when[0],mt_stage_times($p));
}
function mt_active_receipts(array $line): array{
 $reversed=[];foreach($line['events'] as $e)if($e['reverses']!==null)$reversed[(int)$e['reverses']]=true;
 return array_values(array_filter($line['events'],fn($e)=>(int)$e['qty']>0&&!isset($reversed[(int)$e['id']])));
}
function mt_first_order(int $id): ?string{
 $dates=[];foreach(mt_parcels($id) as $p){$day=mt_milestone_dates($p)['ordered']??null;if($day)$dates[]=$day;}return $dates?min($dates):null;
}
function mt_validate_receipt_day(array $i,array $t,string $day): void{
 $first=mt_first_order($i['id']);
 if(($i['service_type']??'goods_delivery')!=='delivery_only'&&($day<$t['paid_on']||($first&&$day<$first)))throw new InvalidArgumentException('Receipt date cannot precede payment or order placement.');
}
function mt_validate_dispatch_dates(array $i): void{
 $summary=mt_receiving_summary($i);$dispatch=[];
 foreach(mt_parcels($i['id']) as $p){
  $dates=mt_milestone_dates($p);$day=$dates['shipped']??null;
  if(!$day)continue;
  foreach(mt_allocations((int)$p['id']) as $a)$dispatch[$a['line_key']][$day]=($dispatch[$a['line_key']][$day]??0)+(int)$a['qty'];
 }
 foreach($dispatch as $k=>$byDay){
  if(!isset($summary['lines'][$k]))throw new InvalidArgumentException('Review changed invoice items before amending shipping dates.');
  $receipts=mt_active_receipts($summary['lines'][$k]);ksort($byDay);$total=0;
  foreach($byDay as $day=>$qty){$total+=$qty;$received=0;foreach($receipts as $e)if($e['received_on']<=$day)$received+=(int)$e['qty'];
   if($total>$received)throw new InvalidArgumentException('A dispatched quantity would precede its confirmed China depot receipt. Correct the receipt or shipment date first.');
  }
 }
}
function mt_amend_history(array $i,array $t,array $in): void{
 if(!mt_paid($i,$t))throw new InvalidArgumentException('Confirm payment before amending shipment history.');
 $p=mt_row('SELECT * FROM miv_tracking_parcels WHERE id=? AND invoice_id=?',[(int)($in['parcel_id']??0),$i['id']]);
 if(!$p||(string)($in['version']??'')!==(string)$p['version'])throw new InvalidArgumentException('Parcel changed. Reopen before saving.');
 $note=mt_text($in['note']??'');if(!$note||($in['verified']??'')!=='yes')throw new InvalidArgumentException('Confirm the actual dates and enter the reason for this amendment.');
 $keys=array_keys(mt_stages());$before=mt_milestone_dates($p);$after=$before;
 $target=$in['current_stage']??$p['stage'];
 if(!is_string($target)||($target!==$p['stage']&&!in_array($target,['ordered','shipped','transit_sa'],true)))throw new InvalidArgumentException('Choose a valid historical stage.');
 $old=array_search($p['stage'],$keys,true);$new=array_search($target,$keys,true);
 if($old===false||$new===false||$new<$old)throw new InvalidArgumentException('History amendments must not move a confirmed shipment backwards.');
 foreach(['ordered','shipped','transit_sa'] as $stage){
  $day=mt_date($in['milestone'][$stage]??'',false,true);
  if($day!==null){if(array_search($stage,$keys,true)>$new)throw new InvalidArgumentException('A confirmed date cannot be ahead of the selected current status.');$after[$stage]=$day;}
 }
 if($new>=2&&empty($after['ordered']))throw new InvalidArgumentException('Enter the actual order placed date.');
 if($new>=array_search('shipped',$keys,true)&&empty($after['shipped']))throw new InvalidArgumentException('Enter the actual dispatch date.');
 if($new>=array_search('transit_sa',$keys,true)&&empty($after['transit_sa'])&&$target==='transit_sa')throw new InvalidArgumentException('Enter the actual date the shipment was confirmed in transit.');
 // Scheduled is a planning event, not a physical milestone.
 $last=null;foreach($keys as $k){if($k==='scheduled'||!isset($after[$k]))continue;$day=$after[$k];if($last&&$day<$last)throw new InvalidArgumentException('Actual milestone dates must be in chronological order.');$last=$day;}
 if(($i['service_type']??'goods_delivery')!=='delivery_only'&&isset($after['ordered'])&&$after['ordered']<$t['paid_on'])throw new InvalidArgumentException('Order placed date cannot precede confirmed payment.');
 if($before===$after&&$target===$p['stage'])throw new InvalidArgumentException('No milestone changes to save.');
 mt_exec('UPDATE miv_tracking_parcels SET stage=?,version=version+1,updated=? WHERE id=?',[$target,mt_now(),$p['id']]);
 mt_exec('INSERT INTO miv_tracking_events(parcel_id,kind,stage,day,note,before_json,after_json,updated) VALUES(?,?,?,?,?,?,?,?)',[$p['id'],'history',$target,date('Y-m-d'),$note,json_encode(['stage'=>$p['stage'],'milestones'=>$before],JSON_THROW_ON_ERROR),json_encode(['stage'=>$target,'milestones'=>$after],JSON_THROW_ON_ERROR),mt_now()]);
 $summary=mt_receiving_summary($i);foreach($summary['lines'] as $line)foreach(mt_active_receipts($line) as $e)mt_validate_receipt_day($i,$t,$e['received_on']);
 mt_validate_dispatch_dates($i);
}
function mt_render_history_editor(array $i,array $p,bool $paid): void{
 if(!$paid)return;
 $dates=mt_milestone_dates($p);$keys=array_keys(mt_stages());$pos=array_search($p['stage'],$keys,true);
 echo '<details class="mt-history-editor"><summary>Amend dates / add existing shipment history</summary><p>Use the actual dates from before tracking was introduced. Leave unknown dates blank; no unconfirmed event will be published. To add depot receipts, use the item receiving section above after confirming the order placed date.</p><form method="post"><input type="hidden" name="csrf" value="'.h(csrf()).'"><input type="hidden" name="invoice_id" value="'.$i['id'].'"><input type="hidden" name="action" value="amend_history"><input type="hidden" name="parcel_id" value="'.$p['id'].'"><input type="hidden" name="version" value="'.$p['version'].'"><div class="mt-grid">';
 foreach(['ordered'=>'Actual order placed date','shipped'=>'Actual date shipped from China','transit_sa'=>'Actual date confirmed in transit to SA'] as $k=>$label)echo '<label>'.h($label).'<input type="date" name="milestone['.$k.']" value="'.h($dates[$k]??'').'" max="'.date('Y-m-d').'"></label>';
 echo '<label>Confirmed current status<select name="current_stage"><option value="'.h($p['stage']).'">'.h(mt_label($p['stage'])).' (keep current)</option>';
 foreach(['ordered','shipped','transit_sa'] as $k)if(array_search($k,$keys,true)>$pos)echo '<option value="'.h($k).'">'.h(mt_label($k)).'</option>';
 echo '</select></label></div><label>Reason for historical update / correction<input name="note" maxlength="600" required placeholder="Recorded from supplier or courier records"></label><label class="mt-check"><input type="checkbox" name="verified" value="yes" required> I confirm these are the actual dates and shipment status.</label><button class="miv-btn miv-btn-primary">Save confirmed history</button></form></details>';
}
// Both tracking sources supply only customer-visible fields to this view.
// Keep invoice receipts separate because a receipt can span several parcels.
function mt_customer_events(array $events,bool $private=false): void{
 if(!$events)return;
 echo '<ol class="mt-timeline mt-confirmed-timeline">';
 foreach($events as $index=>$e){
  echo '<li'.($index===0?' class="mt-current"':'').'><small>'.h(mt_display($e['day'])).(!empty($e['clock'])?' · '.h($e['clock']).' CAT':'').'</small><strong>'.h($e['title']).'</strong>';
  if(!empty($e['detail']))echo '<p>'.h($e['detail']).'</p>';
  if($private&&!empty($e['note']))echo '<p>'.nl2br(h($e['note'])).'</p>';
  if(!empty($e['warehouse']))mt_warehouse_gallery($e['warehouse']);
  echo '</li>';
 }
 echo '</ol>';
}
function mt_customer_parcels(array $cards,string $partial=''): void{
 $count=count($cards);
 if(!$count)return;
 if($count>1){
  $ready=array_filter($cards,fn($c)=>$c['ready']);
  $done=count(array_filter($cards,fn($c)=>$c['done']));
  if($done===$count)$message='All parcels have been handed over.';
  elseif(!$ready)$message=$done?'No more parcels are ready for collection yet.':'No parcels are ready for collection yet.';
  elseif(count($ready)===$count)$message='All parcels are ready for collection.';
  elseif(count($ready)===1)$message='Only Parcel '.reset($ready)['number'].' is ready for collection.';
  else $message=count($ready).' of '.$count.' parcels are ready for collection.';
  echo '<section class="miv-card parcel-summary"><h2>'.$count.' parcels</h2><p>'.h($message).'</p>';
  foreach($cards as $c){
   $n=$c['number'];
   echo '<a class="parcel-jump" href="#parcel-'.$n.'"><span class="parcel-tag">Parcel '.$n.'</span><strong>'.h($c['status']).'</strong><span aria-hidden="true">↓</span></a>';
  }
  echo '</section>';
 }
 if($partial)echo '<p class="mt-alert">'.h($partial).'</p>';
 foreach($cards as $c){
  $n=$c['number'];
  echo '<section class="miv-card mt-customer-history studioHistory parcel-card" id="parcel-'.$n.'" aria-labelledby="parcel-title-'.$n.'">';
  echo '<header><h2 class="parcel-tag" id="parcel-title-'.$n.'">Parcel '.$n.'</h2><h3>'.h($c['status']).'</h3></header>';
  if($c['ready'])echo '<p class="mt-alert">Please contact MIV Shipping to arrange collection of Parcel '.$n.'.</p>';
  if(!empty($c['delayed']))echo '<p class="mt-alert mt-error"><strong>Shipment delayed</strong>'.(!empty($c['reason'])?'<br>'.nl2br(h($c['reason'])):'').'</p>';
  if($c['items']){
   echo '<h3>Contents</h3><ul class="parcel-contents">';
   foreach($c['items'] as [$qty,$name])echo '<li><b>'.(int)$qty.' ×</b><span>'.h($name).'</span></li>';
   echo '</ul>';
  }
  foreach($c['estimates'] as $label=>$when){
   if(!$when)continue;
   $date=mt_display(substr($when,0,10)).(strlen($when)>10?' · '.substr($when,11,5).' CAT':'');
   echo '<div class="mt-customer-eta"><small>'.h($label).'</small><strong>'.h($date).'</strong><small>Estimate · subject to change</small></div>';
  }
  if($c['events']){
   echo '<h3>Tracking history · Parcel '.$n.'</h3>';
   mt_customer_events($c['events']);
  }
  echo '</section>';
 }
}
function mt_customer_timeline(array $i,array $t,bool $private): void{
 $parcels=mt_parcels($i['id']);$events=[];$first=mt_first_order($i['id']);$cards=[];
 $firstClock=null;if($first)foreach($parcels as $parcel){$event=mt_stage_times($parcel)['ordered']??null;if($event&&$event[0]===$first&&$event[1]!==null)$firstClock=$firstClock===null?$event[1]:min($firstClock,$event[1]);}
 if($first)$events[]=['day'=>$first,'clock'=>$firstClock,'rank'=>1,'title'=>'Order placed','detail'=>'','id'=>0];
 elseif(mt_paid($i,$t))$events[]=['day'=>$t['paid_on'],'rank'=>0,'title'=>'Payment confirmed','detail'=>'','id'=>0];
 $summary=mt_receiving_summary($i);$proofs=mt_warehouse_public($i,$t);$byReceipt=[];$byDay=[];
 foreach($proofs as $proof){if((int)$proof['receipt_id']>0)$byReceipt[(int)$proof['receipt_id']][]=$proof;else $byDay[$proof['day']][]=$proof;}
 if(!$summary['review'])foreach($summary['lines'] as $line)foreach(mt_active_receipts($line) as $e){
  $photos=$byReceipt[(int)$e['id']]??[];
  $events[]=['day'=>$e['received_on'],'rank'=>2,'title'=>'Received at China depot','detail'=>$line['name'].' · '.(int)$e['qty'].' unit(s)','id'=>(int)$e['id'],'note'=>$e['note'],'warehouse'=>$photos];
 }
 foreach($byDay as $day=>$photos)$events[]=['day'=>$day,'rank'=>3,'title'=>'Warehouse confirmation','detail'=>'China depot · photo confirmation','id'=>(int)$photos[0]['id'],'warehouse'=>$photos];
 foreach($parcels as $index=>$p){
  $times=mt_stage_times($p);
  $history=[];
  foreach(mt_stages() as $stage=>$title){
   if(in_array($stage,['awaiting','paid','ordered','scheduled'],true)||empty($times[$stage][0]))continue;
   $history[]=['day'=>$times[$stage][0],'clock'=>$times[$stage][1]??null,'title'=>$title];
  }
  $items=[];
  foreach(mt_allocations((int)$p['id']) as $a)$items[]=[(int)$a['qty'],$a['item_name']];
  $stage=$p['stage'];
  if(!$history&&!$items&&!isset($times['ordered'])&&$stage!=='scheduled'&&!($stage==='paid'&&$p['ship_on']))continue;

  $estimates=[];
  if(in_array($stage,['paid','ordered','scheduled'],true))$estimates['Expected dispatch']=$p['ship_on'];
  elseif(in_array($stage,['shipped','transit_sa'],true))$estimates['Estimated arrival in South Africa']=$p['eta_sa'];
  elseif(!in_array($stage,['awaiting','ready','completed'],true))$estimates['Estimated arrival in Namibia']=$p['eta_na'];
  if($pickup=mt_pickup_eta($p))$estimates['Estimated collection in South Africa']=$pickup;
  $status=mt_label($stage);
  if(in_array($stage,['paid','ordered','scheduled'],true))$status='Not yet shipped';
  elseif($stage==='ready')$status='Ready for collection';
  $cards[]=['number'=>$index+1,'status'=>$status,'items'=>$items,'estimates'=>$estimates,
   'ready'=>$stage==='ready','done'=>$stage==='completed','events'=>array_reverse($history),
   'delayed'=>(bool)$p['delay'],'reason'=>$private?$p['delay']:null];
 }
 $dispatch=mt_dispatch_state($i,$summary);
 $partial=$dispatch['sent']&&$dispatch['pending']>0?'Items · '.array_sum($dispatch['sent']).' of '.$summary['qty'].' shipped · '.$dispatch['pending'].' not yet shipped':'';
 mt_customer_parcels($cards,$partial);
 usort($events,fn($a,$b)=>[$b['day'],$b['rank'],$b['id']]<=>[$a['day'],$a['rank'],$a['id']]);
 echo '<section class="miv-card mt-customer-history parcel-order"><h2>'.($cards?'Order and China depot':h($events[0]['title']??'No shipment updates yet')).'</h2>';
 if($events)mt_customer_events($events,$private);
 else echo '<p>Updates will appear here once confirmed by MIV Shipping.</p>';
 if($private){
  foreach($parcels as $index=>$p){$media=[];foreach(mt_events((int)$p['id']) as $e)foreach(mt_rows('SELECT id FROM miv_tracking_images WHERE event_id=? ORDER BY id',[$e['id']]) as $f)$media[]=$f;
   if($media){echo '<h3>Shipment photos'.(count($parcels)>1?' · Parcel '.($index+1):'').'</h3>';foreach($media as $f){$url='/track.php?photo='.(int)$f['id'];echo '<a href="'.h($url).'"><img class="mt-photo" loading="lazy" src="'.h($url).'" alt="Shipment photo"></a>';}}
  }
 }
 echo '</section>';
}


// Explicitly approved warehouse evidence is separate from older private parcel photos.
function mt_warehouse_rows(int $invoice): array{
 return mt_table('miv_tracking_warehouse_photos')?mt_rows('SELECT id,invoice_id,receipt_id,day,visible,created,withdrawn FROM miv_tracking_warehouse_photos WHERE invoice_id=? ORDER BY day DESC,id DESC',[$invoice]):[];
}
function mt_warehouse_receipts(array $i): array{
 $summary=mt_receiving_summary($i);$out=[];
 if(!$summary['review'])foreach($summary['lines'] as $line)foreach(mt_active_receipts($line) as $e)$out[(int)$e['id']]=$e;
 return $out;
}
function mt_warehouse_public(array $i,array $t): array{
 if(!mt_paid($i,$t)||!mt_first_order($i['id']))return [];
 $valid=mt_warehouse_receipts($i);$out=[];
 foreach(mt_warehouse_rows($i['id']) as $r){
  if(!(int)$r['visible'])continue;
  if((int)$r['receipt_id']>0){if(!isset($valid[(int)$r['receipt_id']]))continue;$r['day']=$valid[(int)$r['receipt_id']]['received_on'];}
  $out[]=$r;
 }
 return $out;
}
function mt_save_warehouse(array $i,array $t,array $in,array $images): void{
 if(($in['action']??'')==='warehouse_withdraw'){
  $r=mt_row('SELECT id FROM miv_tracking_warehouse_photos WHERE id=? AND invoice_id=? AND visible=1',[(int)($in['warehouse_id']??0),$i['id']]);
  if(!$r)throw new InvalidArgumentException('Warehouse photo is unavailable.');
  mt_exec('UPDATE miv_tracking_warehouse_photos SET visible=0,withdrawn=? WHERE id=?',[mt_now(),$r['id']]);return;
 }
 if(!mt_paid($i,$t)||!mt_first_order($i['id']))throw new InvalidArgumentException('Confirm payment and order placement before publishing warehouse evidence.');
 if(($in['publish']??'')!=='yes')throw new InvalidArgumentException('Confirm the images are suitable for customer tracking before publishing.');
 $rid=(int)($in['receipt_id']??0);$receipts=mt_warehouse_receipts($i);
 if($rid!==0){
  if(!isset($receipts[$rid]))throw new InvalidArgumentException('Select an active receipt for this invoice.');
  $day=$receipts[$rid]['received_on'];
 }else{
  $day=mt_date($in['day']??'');mt_validate_receipt_day($i,$t,$day);
  if($day<mt_first_order($i['id']))throw new InvalidArgumentException('Warehouse confirmation cannot precede order placement.');
 }
 $existing=(int)($in['existing_photo']??0);
 if($existing){
  $r=mt_row('SELECT f.content FROM miv_tracking_images f JOIN miv_tracking_events e ON e.id=f.event_id JOIN miv_tracking_parcels p ON p.id=e.parcel_id WHERE f.id=? AND p.invoice_id=?',[$existing,$i['id']]);
  if(!$r)throw new InvalidArgumentException('The selected photo does not belong to this invoice.');
  $images[]=$r['content'];
 }
 if(!$images||count($images)>4)throw new InvalidArgumentException('Choose one to four warehouse confirmation images.');
 $q=db()->prepare('INSERT INTO miv_tracking_warehouse_photos(invoice_id,receipt_id,day,content,digest,visible,created) VALUES(?,?,?,?,?,1,?) ON CONFLICT(invoice_id,receipt_id,day,digest) DO NOTHING');
 foreach($images as $bytes){
  $hash=hash('sha256',$bytes);
  $q->bindValue(1,$i['id'],PDO::PARAM_INT);$q->bindValue(2,$rid,PDO::PARAM_INT);$q->bindValue(3,$day);$q->bindValue(4,$bytes,PDO::PARAM_LOB);$q->bindValue(5,$hash);$q->bindValue(6,mt_now());$q->execute();
 }
}
function mt_warehouse_image(int $photo,array $i,array $t,bool $owner=false,bool $download=false): void{
 if(!mt_table('miv_tracking_warehouse_photos')){http_response_code(404);exit;}
 if(!$owner){
  $allowed=array_map('intval',array_column(mt_warehouse_public($i,$t),'id'));
  if(!in_array($photo,$allowed,true)){http_response_code(404);exit;}
 }
 $r=mt_row('SELECT content FROM miv_tracking_warehouse_photos WHERE id=? AND invoice_id=?',[$photo,$i['id']]);
 if(!$r){http_response_code(404);exit;}
 header('Cache-Control: private, no-store');header('X-Content-Type-Options: nosniff');header('Content-Type: image/jpeg');
 header('Content-Disposition: '.($download?'attachment':'inline').'; filename="MIV-warehouse-confirmation-'.$photo.'.jpg"');
 header('Content-Length: '.strlen($r['content']));echo $r['content'];exit;
}
function mt_warehouse_gallery(array $photos,string $base='/tracking?warehouse_photo='): void{
 echo '<div class="mt-warehouse-gallery" aria-label="Warehouse confirmation images">';
 foreach($photos as $photo){
  $url=$base.(int)$photo['id'];
  echo '<div class="mt-warehouse-image"><a class="mt-warehouse-thumb" href="'.h($url).'" target="_blank" rel="noopener" aria-label="Open warehouse confirmation image"><img loading="lazy" alt="Warehouse confirmation photo" src="'.h($url).'"></a><div class="mt-warehouse-links"><small>Warehouse confirmation</small><a href="'.h($url).'" target="_blank" rel="noopener">Open image</a><a href="'.h($url.'&download=1').'" download>Download image</a></div></div>';
 }
 echo '</div>';
}
function mt_render_warehouse_admin(array $i,array $t): void{
 if(!mt_paid($i,$t)||!mt_first_order($i['id']))return;
 $receipts=mt_warehouse_receipts($i);$saved=mt_warehouse_rows($i['id']);
 echo '<section class="miv-card" id="warehouse-confirmation"><small>CHINA DEPOT</small><h2>Warehouse confirmation photos</h2><p>Publish a photo beside the warehouse confirmation in the customer timeline. Attach it to a confirmed item receipt or record a dated warehouse confirmation for the shipment.</p><form method="post" enctype="multipart/form-data"><input type="hidden" name="csrf" value="'.h(csrf()).'"><input type="hidden" name="invoice_id" value="'.$i['id'].'"><input type="hidden" name="action" value="warehouse_photo"><label>Attach to<select name="receipt_id"><option value="0">General warehouse confirmation</option>';
 foreach($receipts as $r)echo '<option value="'.(int)$r['id'].'">'.h($r['item_name'].' · '.(int)$r['qty'].' unit(s) · '.mt_display($r['received_on'])).'</option>';
 echo '</select></label><label>Actual confirmation date (general confirmation only)<input type="date" name="day" value="'.date('Y-m-d').'" max="'.date('Y-m-d').'"></label><label>Upload warehouse photos (up to 4, 5 MB each)<input type="file" name="photos[]" accept="image/jpeg,image/png,image/webp" multiple></label>';
 $old=mt_rows('SELECT f.id,e.day,p.label FROM miv_tracking_images f JOIN miv_tracking_events e ON e.id=f.event_id JOIN miv_tracking_parcels p ON p.id=e.parcel_id WHERE p.invoice_id=? ORDER BY f.id DESC',[$i['id']]);
 if($old){echo '<details><summary>Use an already uploaded photo</summary><p>Review the image before selecting it for customer access.</p>';foreach($old as $r){$url='/shipments.php?id='.$i['id'].'&photo='.(int)$r['id'];echo '<label class="mt-check mt-warehouse-pick"><input type="radio" name="existing_photo" value="'.(int)$r['id'].'"><a href="'.h($url).'" target="_blank" rel="noopener"><img class="mt-photo" src="'.h($url).'" alt="Existing private photo"></a><span>'.h($r['label'].' · '.mt_display($r['day'])).'</span></label>';}echo '<label class="mt-check"><input type="radio" name="existing_photo" value="0" checked> No existing photo selected</label></details>';}
 echo '<label class="mt-check"><input type="checkbox" name="publish" value="yes" required> I confirm the photo shows only this customer’s goods and has no addresses, personal labels or private details. It may be opened and downloaded via invoice-number tracking.</label><button class="miv-btn miv-btn-primary">Publish warehouse confirmation</button></form>';
 if($saved){echo '<h3>Published warehouse confirmations</h3>';foreach($saved as $r){$active=(int)$r['visible']===1;$valid=(int)$r['receipt_id']===0||isset($receipts[(int)$r['receipt_id']]);echo '<div class="mt-warehouse-admin-row"><small>'.h(mt_display($receipts[(int)$r['receipt_id']]['received_on']??$r['day'])).' · '.($active&&$valid?'Customer visible':($active?'Receipt no longer active':'Withdrawn')).'</small>';mt_warehouse_gallery([$r],'/shipments.php?id='.$i['id'].'&warehouse_photo=');if($active)echo '<form method="post" data-mt-confirm="Remove this confirmation image from customer tracking?"><input type="hidden" name="csrf" value="'.h(csrf()).'"><input type="hidden" name="invoice_id" value="'.$i['id'].'"><input type="hidden" name="action" value="warehouse_withdraw"><input type="hidden" name="warehouse_id" value="'.(int)$r['id'].'"><button class="miv-btn miv-btn-secondary">Remove from customer view</button></form>';echo '</div>';}}
 echo '</section>';
}
