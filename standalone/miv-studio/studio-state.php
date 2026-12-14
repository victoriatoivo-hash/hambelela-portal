<?php
declare(strict_types=1);
require_once __DIR__.'/bootstrap.php';
require_role('owner_admin');
require_once __DIR__.'/tracking-store.php';
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: private, no-store');
$user=current_user();
$owner=(int)$user['id'];

function studio_check($ok,string $msg='Check the shipment details.'): void {
    if(!$ok)throw new InvalidArgumentException($msg);
}
function studio_time($at): string {
    studio_check(is_string($at)&&preg_match('/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/D',$at));
    $day=mt_date(substr($at,0,10));
    mt_clock($day,substr($at,11));
    return $at;
}
function studio_dates($dates,string $last=''): void {
    studio_check(is_array($dates)&&array_keys($dates)===range(0,6));
    $pending=false;
    foreach($dates as $time){
        if($time===''){$pending=true;continue;}
        studio_check(!$pending&&studio_time($time)>=$last,'Shipment times must follow the previous event.');
        $last=$time;
    }
    studio_check(!empty($dates[0]));
}
function studio_collection(array $record): void {
    $dates=$record['dates']??[];
    $events=$record['saEvents']??[];
    $keys=['warehouse_sa','still_warehouse_sa','awaiting_collection_sa'];
    studio_check(is_array($events)&&!array_diff(array_keys($events),$keys));
    $last=$dates[2]??'';
    foreach($keys as $key){
        if(!isset($events[$key]))continue;
        $at=studio_time($events[$key]['at']??null);
        studio_check($last&&$last<=$at,'South Africa warehouse updates must follow arrival and earlier updates.');
        if($key==='awaiting_collection_sa')mt_pickup_time($events[$key]['estimate']??null,$at);
        $last=$at;
    }
    if(!empty($record['saCollection'])){
        $at=studio_time($record['saCollection']);
        studio_check($last&&$last<=$at,'Collection must follow the South Africa warehouse updates.');
        $last=$at;
    }
    studio_check(empty($dates[3])||$last<=$dates[3],'South Africa warehouse updates must precede departure.');
}
function studio_rows(int $owner): array {
    $row=mt_table('miv_studio')?mt_row('SELECT revision,info FROM miv_studio WHERE owner_id=?',[$owner]):null;
    return ['revision'=>(int)($row['revision']??0),'data'=>$row?json_decode($row['info'],true,64,JSON_THROW_ON_ERROR):null];
}
function studio_photo(&$v,int $owner): void {
    if(empty($v))return;
    if(is_string($v)&&preg_match('~^/studio-state\.php\?image=[0-9a-f]{32}$~D',$v))return;
    studio_check(is_string($v)&&strpos($v,'data:image/jpeg;base64,')===0,'Select a JPEG photograph.');
    $bin=base64_decode(substr($v,23),true);
    studio_check($bin&&strlen($bin)<=650000&&substr($bin,0,2)==="\xff\xd8",'Please choose a smaller photo.');
    $id=bin2hex(random_bytes(16));
    $stmt=db()->prepare('INSERT INTO miv_studio_images VALUES(?,?,?)');
    $stmt->bindValue(1,$owner,PDO::PARAM_INT);$stmt->bindValue(2,$id);$stmt->bindValue(3,$bin,PDO::PARAM_LOB);$stmt->execute();
    $v='/studio-state.php?image='.$id;
}
function studio_check_state(array &$s,int $owner,array $old): void {
    foreach(['batches','orders','ledger','limits'] as $field)studio_check(is_array($s[$field]??null));
    foreach(['cnFree','naFree','cnFee','naFee'] as $field)studio_check(is_numeric($s[$field]??null)&&$s[$field]>=0);
    foreach($s['contacts']??[] as $id=>$contact){
        studio_check(ctype_digit((string)$id)&&is_array($contact));
        if(($old['contacts'][$id]??null)===$contact)continue;
        studio_check(mt_invoice((int)$id,$owner)!==null,'Invoice unavailable.');
        studio_check(mt_text($contact['name']??'',240)!=='','Enter a contact name.');
        mt_text($contact['phone']??'',80);
        mt_text($contact['address']??'',600);
    }
    foreach($old['contacts']??[] as $id=>$_)studio_check(isset($s['contacts'][$id]),'Reload to include the current contacts.');
    $batches=[];$seen=[];
    foreach($s['batches'] as $b){
        studio_check(preg_match('/^MIV-\d{4}-\d{3,9}$/D',$b['id'])&&!isset($batches[$b['id']]));
        studio_dates($b['dates']);studio_collection($b);
        studio_check(is_int($b['cost'])&&$b['cost']>=0&&$b['departure']<=$b['sa']&&$b['sa']<=$b['na']);
        foreach(['departure','sa','na'] as $field)studio_check(preg_match('/^\d{4}-\d\d-\d\dT\d\d:\d\d$/D',$b[$field]));
        $batches[$b['id']]=$b['dates'];
    }
    foreach($old['orders']??[] as $id=>$o)studio_check(isset($s['orders'][$id]),'Reload to include all existing orders.');
    foreach($s['orders'] as $id=>&$o){
        studio_check(ctype_digit((string)$id));
        $invoice=mt_invoice((int)$id,$owner);
        studio_check($invoice!==null,'Invoice unavailable.');
        if(($old['orders'][$id]??null)===$o && ($old['batches']??[])===$s['batches'])continue;
        $tracker=mt_tracker((int)$id);
        studio_check(!mt_order_started((int)$id),'Existing shipment history must be managed from its invoice.');
        studio_check($tracker&&mt_paid($invoice,$tracker),'Confirm full invoice payment before shipping.');
        $ordered=studio_time($o['ordered']);
        studio_check(substr($ordered,0,10)>=$tracker['paid_on'],'Order date precedes payment.');
        $totals=array_fill(0,count($invoice['items']),0);
        foreach($o['parcels'] as &$p){
            studio_check(preg_match('/^P[\w-]{1,110}$/D',$p['id'])&&!isset($seen[$p['id']]));
            $seen[$p['id']]=true;
            studio_check(studio_time($p['at'])>=$ordered&&is_numeric($p['weight'])&&$p['weight']>0);
            studio_check(is_array($p['qty'])&&count($p['qty'])===count($totals)&&array_sum($p['qty'])>0);
            foreach($p['qty'] as $k=>$n){
                studio_check(is_int($n)&&$n>=0&&isset($totals[$k]));
                $totals[$k]+=$n;
                studio_check($totals[$k]<=$invoice['items'][$k]['quantity'],'Received quantity exceeds invoice.');
            }
            if($p['batch']!==''){
                studio_check(isset($batches[$p['batch']]));
                $d=$p['dates']??$batches[$p['batch']];
                studio_dates($d,$p['at']);studio_collection($p);
                if(!empty($p['notice']))studio_check($d[6]&&studio_time($p['notice'])>=$d[6]);
                if(!empty($p['handover'])){
                    studio_check($d[6]&&studio_time($p['handover']['at'])>=($p['notice']??$d[6]));
                    studio_photo($p['handover']['photo'],$owner);
                }
            }else studio_check(empty($p['dates'])&&empty($p['handover']));
            studio_photo($p['photo'],$owner);
        }
        unset($p);
        foreach($o['storagePaid']??[] as $pay){
            studio_check(is_int($pay['amt'])&&$pay['amt']>0);
            studio_time($pay['at']);
        }
    }
    unset($o);
}
try{
    if(isset($_GET['image'])){
        $row=mt_table('miv_studio_images')?mt_row('SELECT image FROM miv_studio_images WHERE owner_id=? AND image_key=?',[$owner,$_GET['image']]):null;
        if(!$row){http_response_code(404);exit;}
        header('Content-Type: image/jpeg');echo $row['image'];exit;
    }
    if($_SERVER['REQUEST_METHOD']==='POST'){
        if(!valid_csrf()){http_response_code(403);throw new InvalidArgumentException('Sign in again before saving.');}
        $input=json_decode(file_get_contents('php://input'),true,64,JSON_THROW_ON_ERROR);
        studio_check(($input['owner']??0)===$owner,'Signed-in account changed.');
        db()->exec('CREATE TABLE IF NOT EXISTS miv_studio(owner_id INTEGER PRIMARY KEY, revision INTEGER NOT NULL, info TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS miv_studio_images(owner_id INTEGER NOT NULL,image_key TEXT PRIMARY KEY,image BLOB NOT NULL);
            CREATE TABLE IF NOT EXISTS miv_studio_changes(owner_id INTEGER,revision INTEGER,updated TEXT,operation TEXT,PRIMARY KEY(owner_id,revision))');
        mt_tx(function()use($input,$owner){
            $prev=studio_rows($owner);
            studio_check($prev['revision']===$input['revision'],'This workspace changed elsewhere. Reload before saving.');
            $s=$input['data'];
            studio_check(is_array($s));
            studio_check_state($s,$owner,$prev['data']??[]);
            $json=json_encode($s,JSON_THROW_ON_ERROR);
            $rev=$prev['revision']+1;
            mt_exec('INSERT OR REPLACE INTO miv_studio VALUES(?,?,?)',[$owner,$rev,$json]);
            mt_exec('INSERT INTO miv_studio_changes VALUES(?,?,?,?)',[$owner,$rev,mt_now(),mt_text($input['operation']??'',120)]);
        });
    }
    echo json_encode(['ok'=>true,'owner'=>$owner,'name'=>$user['name']]+studio_rows($owner),JSON_THROW_ON_ERROR);
}catch(InvalidArgumentException $e){
    if(http_response_code()<400)http_response_code(422);
    echo json_encode(['ok'=>false,'message'=>$e->getMessage()]);
}catch(Throwable $e){http_response_code(500);echo '{"ok":false,"message":"Could not save or load shipping details. Refresh before retrying."}';}
