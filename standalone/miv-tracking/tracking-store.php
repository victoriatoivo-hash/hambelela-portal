<?php
declare(strict_types=1);
function mt_schema(): void {
 db()->exec("CREATE TABLE IF NOT EXISTS miv_tracking(invoice_id INTEGER PRIMARY KEY REFERENCES miv_invoices(id),owner_id INTEGER NOT NULL,secret TEXT NOT NULL UNIQUE,paid_on TEXT,paid_cents INTEGER,version INTEGER NOT NULL DEFAULT 1,updated TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS miv_tracking_parcels(id INTEGER PRIMARY KEY AUTOINCREMENT,invoice_id INTEGER NOT NULL REFERENCES miv_tracking(invoice_id),label TEXT NOT NULL,stage TEXT NOT NULL,ship_on TEXT,eta_sa TEXT,eta_na TEXT,delay TEXT,version INTEGER NOT NULL DEFAULT 1,updated TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS miv_tracking_events(id INTEGER PRIMARY KEY AUTOINCREMENT,parcel_id INTEGER NOT NULL REFERENCES miv_tracking_parcels(id),kind TEXT NOT NULL,stage TEXT NOT NULL,day TEXT NOT NULL,note TEXT NOT NULL,before_json TEXT NOT NULL,after_json TEXT NOT NULL,updated TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS miv_tracking_images(id INTEGER PRIMARY KEY AUTOINCREMENT,event_id INTEGER NOT NULL REFERENCES miv_tracking_events(id),content BLOB NOT NULL);
 CREATE TABLE IF NOT EXISTS miv_tracking_payments(id INTEGER PRIMARY KEY AUTOINCREMENT,invoice_id INTEGER NOT NULL,paid_on TEXT NOT NULL,cents INTEGER NOT NULL,note TEXT NOT NULL,updated TEXT NOT NULL);
 CREATE INDEX IF NOT EXISTS mt_parcel_idx ON miv_tracking_parcels(invoice_id);CREATE INDEX IF NOT EXISTS mt_event_idx ON miv_tracking_events(parcel_id);");
}
function mt_stages(): array{return ['awaiting'=>'Awaiting payment confirmation','paid'=>'Payment received','ordered'=>'Order placed','scheduled'=>'Shipping scheduled','shipped'=>'Shipped from China','transit_sa'=>'In transit to South Africa','arrived_sa'=>'Arrived in South Africa','collected_sa'=>'Collected in South Africa','transit_na'=>'In transit to Namibia','border'=>'At border / NamRA customs','cleared'=>'Customs cleared','transit_depot'=>'In transit to depot','depot_collection'=>'Depot collection in progress','ready'=>'Arrived · Contact MIV Shipping','completed'=>'Handed over to customer'];}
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
 if($a==='parcel'){$rows=mt_parcels($id);if(count($rows)>=25)throw new InvalidArgumentException('Maximum 25 parcels.');$label=mt_text($in['label']??'',100)?:'Parcel '.(count($rows)+1);foreach($rows as $p)if(strcasecmp($p['label'],$label)===0)throw new InvalidArgumentException('Use a unique parcel name.');mt_exec('INSERT INTO miv_tracking_parcels(invoice_id,label,stage,updated) VALUES(?,?,?,?)',[$id,$label,mt_paid($i,$t)?'paid':'awaiting',mt_now()]);return;}
 if($a!=='update'||!mt_paid($i,$t))throw new InvalidArgumentException('Confirm full invoice payment before updating shipments.');
 $p=mt_row('SELECT * FROM miv_tracking_parcels WHERE id=? AND invoice_id=?',[(int)($in['parcel_id']??0),$id]);
 if(!$p||(string)($in['version']??'')!==(string)$p['version'])throw new InvalidArgumentException('Parcel changed. Reload before saving.');
 $n=$p;$note=mt_text($in['note']??'');$day=mt_date($in['day']??'');$kind=isset($in['stage'])?'stage':($in['kind']??'');
 if($kind==='stage'){
 $keys=array_keys(mt_stages());$old=array_search($p['stage'],$keys,true);$new=array_search($in['stage'],$keys,true);
 if($new===false||$old===false||$new<2||$new<=$old)throw new InvalidArgumentException('Choose a later shipment stage.');
 if($new>$old+1&&$note==='')throw new InvalidArgumentException('Explain any skipped stages.');
 $last=mt_row("SELECT day FROM miv_tracking_events WHERE parcel_id=? AND kind='stage' ORDER BY id DESC LIMIT 1",[$p['id']]);if($day<$t['paid_on']||($last&&$day<$last['day']))throw new InvalidArgumentException('Stage date cannot precede payment or a prior stage.');
 $n['stage']=$in['stage'];if($n['stage']==='completed')$n['delay']=null;
 }elseif($kind==='delay'){if(!$note||$p['stage']==='completed')throw new InvalidArgumentException('Explain the delay on an active shipment.');$n['delay']=$note;}
 elseif($kind==='resume'){if(!$p['delay']||!$note)throw new InvalidArgumentException('Explain how the delay was resolved.');$n['delay']=null;}
 elseif(!in_array($kind,['eta','photo'],true))throw new InvalidArgumentException('Choose an update type.');
 foreach(['ship_on','eta_sa','eta_na'] as $k)if(array_key_exists($k,$in)){$n[$k]=mt_date($in[$k],true,true);if($p[$k]!==null&&$n[$k]!==$p[$k]&&!$note)throw new InvalidArgumentException('Explain revised or removed expected dates.');}
 if($n['stage']==='scheduled'&&!$n['ship_on'])throw new InvalidArgumentException('Enter an expected shipping date.');
 if($n['eta_sa']&&$n['eta_na']&&$n['eta_na']<$n['eta_sa'])throw new InvalidArgumentException('Namibia ETA cannot precede South Africa ETA.');
 if($kind==='photo'&&!$images)throw new InvalidArgumentException('Attach a photo.');
 $fields=array_flip(['stage','ship_on','eta_sa','eta_na','delay']);$before=array_intersect_key($p,$fields);$after=array_intersect_key($n,$fields);
 if($kind==='eta'&&$before===$after&&!$note&&!$images)throw new InvalidArgumentException('Enter a date, note or photo.');
 mt_exec('UPDATE miv_tracking_parcels SET stage=?,ship_on=?,eta_sa=?,eta_na=?,delay=?,version=version+1,updated=? WHERE id=?',[$n['stage'],$n['ship_on'],$n['eta_sa'],$n['eta_na'],$n['delay'],mt_now(),$p['id']]);
 mt_exec('INSERT INTO miv_tracking_events(parcel_id,kind,stage,day,note,before_json,after_json,updated) VALUES(?,?,?,?,?,?,?,?)',[$p['id'],$kind,$n['stage'],$day,$note,json_encode($before,JSON_THROW_ON_ERROR),json_encode($after,JSON_THROW_ON_ERROR),mt_now()]);
 $event=(int)db()->lastInsertId();$s=db()->prepare('INSERT INTO miv_tracking_images(event_id,content) VALUES(?,?)');foreach($images as $img){$s->bindValue(1,$event,PDO::PARAM_INT);$s->bindValue(2,$img,PDO::PARAM_LOB);$s->execute();}
 });
}
function mt_lookup(string $number,string $secret): ?array{
 if(!preg_match('/^MIV-INV-\d{4}-(\d{6,10})$/D',$number,$m)||!preg_match('/^[a-f0-9]{64}$/D',$secret))return null;
 $i=mt_invoice((int)$m[1]);$t=mt_tracker((int)$m[1]);return $i&&$t&&$i['number']===$number&&$i['owner']===(int)$t['owner_id']&&hash_equals($t['secret'],$secret)?[$i,$t]:null;
}
function mt_grant(): ?array{$g=$_SESSION['miv_tracking_grant']??null;if(!is_array($g)||($g['expires']??0)<time())return null;$i=mt_invoice((int)$g['id']);$t=mt_tracker((int)$g['id']);return $i&&$t&&$i['owner']===(int)$t['owner_id']&&hash_equals(hash('sha256',$t['secret']),$g['hash'])?[$i,$t]:null;}
function mt_photo(int $photo,int $invoice): void{$r=mt_row('SELECT f.content FROM miv_tracking_images f JOIN miv_tracking_events e ON e.id=f.event_id JOIN miv_tracking_parcels p ON p.id=e.parcel_id WHERE f.id=? AND p.invoice_id=?',[$photo,$invoice]);if(!$r){http_response_code(404);exit;}header('Content-Type: image/jpeg');header('Content-Length: '.strlen($r['content']));echo $r['content'];exit;}
function mt_display(?string $s): string{return $s?date('j M Y',strtotime($s)):'Not confirmed';}
function mt_updated(string $s): string{return (new DateTimeImmutable($s))->setTimezone(new DateTimeZone('Africa/Windhoek'))->format('j M Y · H:i');}
function mt_history(array $p,string $url): void{
 foreach(mt_events((int)$p['id']) as $e){$title=['stage'=>mt_label($e['stage']),'eta'=>'Expected dates updated','delay'=>'Shipment delayed','resume'=>'Delay resolved','photo'=>'Shipment photos added'][$e['kind']]??'Update';echo '<li><strong>'.h($title).'</strong><small>'.h(mt_display($e['day'])).' · Posted '.h(mt_updated($e['updated'])).'</small>';
 if($e['note'])echo '<p>'.nl2br(h($e['note'])).'</p>';
 $a=json_decode($e['before_json'],true);$b=json_decode($e['after_json'],true);
 foreach(['ship_on'=>'Expected shipping','eta_sa'=>'South Africa ETA','eta_na'=>'Namibia ETA'] as $k=>$label)if(($a[$k]??null)!==($b[$k]??null))echo '<p>'.h($label).': '.h(mt_display($a[$k]??null)).' → '.h(mt_display($b[$k]??null)).'</p>';
 foreach(mt_rows('SELECT id FROM miv_tracking_images WHERE event_id=? ORDER BY id',[$e['id']]) as $f){$u=$url.(int)$f['id'];echo '<a href="'.h($u).'"><img class="mt-photo" loading="lazy" src="'.h($u).'" alt="Shipment photo"></a>';}echo '</li>';
 }
}
function mt_head(string $title): void{echo '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>'.h($title).' · MIV Shipping</title><link rel="stylesheet" href="/assets/css/miv-shipping.css"><link rel="stylesheet" href="/assets/css/miv-tracking.css"></head><body><main class="miv-app mt-page">';}
function mt_foot(): void{echo '</main><script src="/assets/js/miv-tracking.js" defer></script></body></html>';}
