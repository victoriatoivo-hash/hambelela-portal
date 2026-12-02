<?php
declare(strict_types=1);
namespace Hambelela\Acknowledgments;
require_once __DIR__.'/Material.php';

/** One employee identity, immutable instruction versions and independent recipient responses. */
final class Service
{
    private \PDO $db;
    private $clock;
    public function __construct(\PDO $db,?callable $clock=null){$this->db=$db;$this->clock=$clock;}
    private function rows(string $sql,array $args=[]):array{$s=$this->db->prepare($sql);$s->execute($args);return $s->fetchAll(\PDO::FETCH_ASSOC);}
    public function actor(int $id):array{
        $r=$this->rows("SELECT e.id,e.full_name,r.role_key FROM ops_employees e JOIN ops_roles r ON r.id=e.role_id WHERE e.id=? AND e.status='active'",[$id]);
        if(!$r)throw new \DomainException('Your active employee account is required.');return $r[0];
    }
    private function owner(int $id):void{if($this->actor($id)['role_key']!=='owner_admin')throw new \DomainException('Owner permission is required.');}
    private function now():string{return $this->clock?($this->clock)():(new \DateTimeImmutable('now',new \DateTimeZone('Africa/Windhoek')))->format('Y-m-d H:i:s');}
    private function localTime(string $value,string $label):?string{
        if($value==='')return null;
        $d=\DateTimeImmutable::createFromFormat('!Y-m-d\TH:i',$value,new \DateTimeZone('Africa/Windhoek'));
        if(!$d||$d->format('Y-m-d\TH:i')!==$value)throw new \DomainException('Choose a valid '.$label.'.');
        return $d->format('Y-m-d H:i:s');
    }
    private function timing(array $body):array{
        $mode=$body['send_mode']??'now';if(!in_array($mode,['now','later'],true))throw new \DomainException('Choose Send Now or Schedule for Later.');
        $scheduled=$mode==='later'?$this->localTime(trim((string)($body['scheduled_at']??'')),'scheduled time'):null;
        $deadline=$this->localTime(trim((string)($body['deadline']??'')),'deadline');
        if($mode==='later'&&(!$scheduled||$scheduled<=$this->now()))throw new \DomainException('Schedule Date & Time must be in the future (Namibia time).');
        if($deadline&&$deadline<($scheduled??$this->now()))throw new \DomainException('Due Date cannot be earlier than the release time.');
        return [$scheduled,$deadline];
    }
    private function token(string $value):string{if(!preg_match('/^[a-f0-9-]{36}$/i',$value))throw new \DomainException('Refresh the form before submitting.');return strtolower($value);}
    public static function sanitize(string $html):string{
        if(strlen($html)>40000)throw new \DomainException('Instruction is too long.');
        $document=new \DOMDocument();$previous=libxml_use_internal_errors(true);
        $document->loadHTML('<?xml encoding="UTF-8"><div>'.$html.'</div>',LIBXML_NONET);libxml_clear_errors();libxml_use_internal_errors($previous);
        $render=function($node)use(&$render):string{
            if($node instanceof \DOMText)return htmlspecialchars($node->nodeValue,ENT_QUOTES|ENT_SUBSTITUTE,'UTF-8');
            if(!($node instanceof \DOMElement))return '';
            $tag=strtolower($node->tagName);if(in_array($tag,['script','style','iframe','object','svg','math'],true))return '';
            $children='';foreach($node->childNodes as $child)$children.=$render($child);
            if($tag==='br')return '<br>';if(in_array($tag,['p','strong','b','ol','ul','li','em'],true))return '<'.$tag.'>'.$children.'</'.$tag.'>';return $children;
        };
        return $render($document->documentElement);
    }
    public function listing(int $actor):array{
        $user=$this->actor($actor);$owner=$user['role_key']==='owner_admin';
        $records=$this->rows("SELECT r.*,(SELECT qa.event_type FROM portal_ack_events qa WHERE qa.recipient_id=r.id AND qa.event_type IN ('answer','answer_received','answer_unclear','answer_reply') ORDER BY qa.id DESC LIMIT 1) conversation_status,i.title,i.version,i.sender_id,i.deadline,i.required,i.created_at,i.root_id,i.release_state,i.scheduled_at,i.released_at,i.schedule_revision,s.full_name sender_name FROM portal_ack_recipients r JOIN portal_ack_instructions i ON i.id=r.instruction_id LEFT JOIN ops_employees s ON s.id=i.sender_id WHERE (r.schedule_active=1 OR EXISTS(SELECT 1 FROM portal_ack_events w WHERE w.recipient_id=r.id AND w.event_type='withdrawn'))".($owner?'':" AND r.employee_id=? AND i.release_state='released'").' ORDER BY i.created_at DESC,r.id DESC',$owner?[]:[$actor]);
        $now=$this->now();foreach($records as &$r){$r['withdrawn']=!(int)$r['schedule_active'];$r['overdue']=!$r['withdrawn']&&$r['release_state']==='released'&&$r['required']&&$r['status']!=='acknowledged'&&$r['deadline']&&$r['deadline']<$now;}unset($r);
        return ['owner'=>$owner,'employee_id'=>$actor,'records'=>$records,'employees'=>$owner?$this->rows("SELECT e.id,e.full_name,r.role_key FROM ops_employees e JOIN ops_roles r ON r.id=e.role_id WHERE e.status='active' ORDER BY e.full_name"):[]];
    }
    public function detail(int $actor,int $id,bool $lock=false):array{
        $user=$this->actor($actor);$rows=$this->rows('SELECT r.*,i.title,i.message_html,i.version,i.root_id,i.sender_id,i.deadline,i.required,i.created_at,i.notify_immediately,i.release_state,i.scheduled_at,i.released_at,i.schedule_revision FROM portal_ack_recipients r JOIN portal_ack_instructions i ON i.id=r.instruction_id WHERE r.id=?'.($lock?' FOR UPDATE':''),[$id]);
        $withdrawn=$rows&&!(int)$rows[0]['schedule_active']&&(bool)$this->rows("SELECT id FROM portal_ack_events WHERE recipient_id=? AND event_type='withdrawn' LIMIT 1",[$id]);
        if(!$rows||($user['role_key']!=='owner_admin'&&((int)$rows[0]['employee_id']!==$actor||$rows[0]['release_state']!=='released'||(!(int)$rows[0]['schedule_active']&&!$withdrawn))))throw new \DomainException('This instruction is not assigned to you.');
        $rows[0]['withdrawn']=$withdrawn;
        $rows[0]['recipients']=$user['role_key']==='owner_admin'?array_column($this->rows('SELECT employee_id FROM portal_ack_recipients WHERE instruction_id=? AND schedule_active=1',[$rows[0]['instruction_id']]),'employee_id'):[];
        return $rows[0]+Material::meta($this->db,(int)$rows[0]['instruction_id'])+['events'=>$this->rows('SELECT v.id,v.actor_id,v.event_type,v.message,v.created_at,e.full_name actor_name FROM portal_ack_events v LEFT JOIN ops_employees e ON e.id=v.actor_id WHERE v.recipient_id=?'.($user['role_key']==='owner_admin'?'':" AND LEFT(v.event_type,9)<>'schedule_'").' ORDER BY v.id',[$id])];
    }
    public function registerInfo(int $actor):array {
        $this->owner($actor);
        $types="'assigned','clarify','reply','explained_personally','acknowledge','answer','answer_reply','answer_unclear','answer_received','image_unclear','image_understood'";
        return $this->rows("SELECT r.id,m.id event_id,m.event_type latest_event_type,m.created_at latest_date,LEFT(m.message,240) latest_message,
          (SELECT c.event_type FROM portal_ack_events c WHERE c.recipient_id=r.id AND c.event_type IN ('image_unclear','image_understood','reply','explained_personally','acknowledge') ORDER BY c.id DESC LIMIT 1) image_turn,
          EXISTS(SELECT 1 FROM portal_ack_events c WHERE c.recipient_id=r.id AND c.event_type='clarify') has_clarification,
          EXISTS(SELECT 1 FROM portal_ack_events c WHERE c.recipient_id=r.id AND c.event_type IN ($types) AND c.actor_id<>? AND c.id>COALESCE(s.event_id,0)) unread
          FROM portal_ack_recipients r LEFT JOIN portal_ack_register_seen s ON s.recipient_id=r.id AND s.owner_id=?
          LEFT JOIN portal_ack_events m ON m.id=(SELECT MAX(v.id) FROM portal_ack_events v WHERE v.recipient_id=r.id AND v.event_type IN ($types))",[$actor,$actor]);
    }
    public function answerAlert(int $actor):?array{
        $this->owner($actor);
        $rows=$this->rows("SELECT r.id,m.id event_id,r.employee_name,LEFT(m.message,160) preview FROM portal_ack_recipients r JOIN portal_ack_instructions i ON i.id=r.instruction_id
         JOIN portal_ack_events m ON m.id=(SELECT MAX(v.id) FROM portal_ack_events v WHERE v.recipient_id=r.id AND v.event_type IN ('answer','answer_received','answer_reply','answer_unclear'))
         LEFT JOIN portal_ack_register_seen s ON s.recipient_id=r.id AND s.owner_id=? WHERE i.sender_id=? AND i.release_state='released' AND r.schedule_active=1 AND m.event_type='answer' AND m.id>GREATEST(COALESCE(s.event_id,0),COALESCE(s.alerted_id,0)) ORDER BY m.id LIMIT 1",[$actor,$actor]);return $rows[0]??null;
    }
    public function registerSeen(int $actor,int $id,int $event,bool $alertOnly=false):void{
        $this->owner($actor);
        $this->db->prepare('INSERT INTO portal_ack_register_seen(owner_id,recipient_id,event_id,alerted_id) SELECT ?,recipient_id,'.($alertOnly?'0':'id').',id FROM portal_ack_events WHERE recipient_id=? AND id=? ON DUPLICATE KEY UPDATE event_id=GREATEST(event_id,VALUES(event_id)),alerted_id=GREATEST(alerted_id,VALUES(alerted_id))')->execute([$actor,$id,$event]);
    }
    private function event(int $recipient,int $actor,string $type,string $message,string $key):void{
        $this->db->prepare('INSERT INTO portal_ack_events(recipient_id,actor_id,event_type,message,request_key,created_at) VALUES(?,?,?,?,?,?)')->execute([$recipient,$actor,$type,$message,$key,$this->now()]);
    }
    /** Withdraw one recipient/version, never erase its response or change sibling versions. */
    public function withdrawal(int $actor,array $body):array{
        $this->owner($actor);
        $key=$this->token((string)($body['request_key']??''));
        $id=(int)($body['recipient_id']??0);
        $operation=(string)($body['operation']??'withdraw');
        $reason=trim((string)($body['reason']??''));
        if(!in_array($operation,['withdraw','restore'],true)||$reason===''||strlen($reason)>2000)
            throw new \DomainException('Enter a reason (up to 2,000 characters).');
        $this->db->beginTransaction();
        try{
            $d=$this->detail($actor,$id,true);
            if($d['release_state']!=='released'||(int)$d['instruction_id']!==(int)($body['instruction_id']??0))
                throw new \DomainException('Refresh and select the sent acknowledgment to withdraw.');
            $type=$operation==='withdraw'?'withdrawn':'restored';
            $previous=$this->rows('SELECT actor_id,recipient_id,event_type FROM portal_ack_events WHERE request_key=?',[$key]);
            if($previous){
                $p=$previous[0];
                if((int)$p['actor_id']!==$actor||(int)$p['recipient_id']!==$id||$p['event_type']!==$type)
                    throw new \DomainException('Invalid repeated request.');
                $this->db->commit();return ['ok'=>true,'duplicate'=>true];
            }
            if($operation==='restore'&&!$d['withdrawn'])throw new \DomainException('This acknowledgment is not withdrawn.');
            if($operation==='withdraw'&&$d['withdrawn']){$this->db->commit();return ['ok'=>true,'duplicate'=>true];}
            $this->db->prepare('UPDATE portal_ack_recipients SET schedule_active=? WHERE id=?')->execute([$operation==='restore'?1:0,$id]);
            $this->event($id,$actor,$type,$reason,$key);
            // Lifecycle events belong in the audit trail, not a fresh actionable notification.
            $this->db->prepare('UPDATE portal_ack_events SET notification_delivered_at=?,evidence_recorded_at=? WHERE request_key=?')->execute([$this->now(),$this->now(),$key]);
            $this->db->commit();return ['ok'=>true,'duplicate'=>false];
        }catch(\Throwable $e){if($this->db->inTransaction())$this->db->rollBack();throw $e;}
    }
    public function send(int $actor,array $body):array{
        $this->owner($actor);$key=$this->token((string)($body['request_key']??''));$title=trim((string)($body['title']??''));$html=self::sanitize((string)($body['message_html']??''));
        if($title===''||strlen($title)>190||trim(strip_tags($html))==='')throw new \DomainException('Enter a title and instruction.');
        $ids=array_values(array_unique(array_filter(array_map('intval',(array)($body['recipients']??[])))));if(!$ids)throw new \DomainException('Select at least one employee.');
        $this->db->beginTransaction();try{
            $this->owner($actor);$previous=$this->rows('SELECT id,sender_id FROM portal_ack_instructions WHERE request_key=? FOR UPDATE',[$key]);
            if($previous){if((int)$previous[0]['sender_id']!==$actor)throw new \DomainException('Submission key belongs to another sender.');$this->db->commit();return ['instruction_id'=>(int)$previous[0]['id'],'duplicate'=>true];}
            [$scheduled,$deadline]=$this->timing($body);
            $root=null;$version=1;
            if(!empty($body['revise_instruction'])){$old=$this->rows('SELECT * FROM portal_ack_instructions WHERE id=? FOR UPDATE',[(int)$body['revise_instruction']]);if(!$old)throw new \DomainException('Original instruction unavailable.');$root=(int)($old[0]['root_id']?:$old[0]['id']);$this->rows('SELECT id FROM portal_ack_instructions WHERE id=? FOR UPDATE',[$root]);$versions=$this->rows('SELECT MAX(version) v FROM portal_ack_instructions WHERE id=? OR root_id=?',[$root,$root]);$version=(int)$versions[0]['v']+1;}
            foreach($ids as $id)$this->actor($id);
            $this->db->prepare('INSERT INTO portal_ack_instructions(root_id,version,request_key,title,message_html,sender_id,deadline,required,notify_immediately,created_at,scheduled_at,release_state,released_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)')->execute([$root,$version,$key,$title,$html,$actor,$deadline,empty($body['required'])?0:1,$scheduled?1:(empty($body['notify_immediately'])?0:1),$this->now(),$scheduled,$scheduled?'scheduled':'released',$scheduled?null:$this->now()]);$instruction=(int)$this->db->lastInsertId();
            foreach($ids as $id){$employee=$this->actor($id);$this->db->prepare('INSERT INTO portal_ack_recipients(instruction_id,employee_id,employee_name) VALUES(?,?,?)')->execute([$instruction,$id,$employee['full_name']]);$recipient=(int)$this->db->lastInsertId();$this->event($recipient,$actor,$scheduled?'scheduled':'assigned',$scheduled?'Scheduled for '.$scheduled.' Africa/Windhoek':'Instruction assigned',self::uuid());}
            Material::save($this->db,$instruction,$body,(int)($body['revise_instruction']??0));
            $this->db->commit();return ['instruction_id'=>$instruction,'duplicate'=>false];
        }catch(\Throwable $e){if($this->db->inTransaction())$this->db->rollBack();throw $e;}
    }
    public static function uuid():string{$h=bin2hex(random_bytes(16));return substr($h,0,8).'-'.substr($h,8,4).'-'.substr($h,12,4).'-'.substr($h,16,4).'-'.substr($h,20);}
    private static function berryRsvp(string $message):string{
        $answer=json_decode($message,true);
        if(!is_array($answer))throw new \DomainException('Open the outing poll and select your answers.');
        $options=[
            'attendance'=>['Count me in!','Not sure yet','I can’t make it'],
            'drink'=>['Water','Juice','Soft drink','Something else'],
            'diet'=>['None','Yes','I’ll tell Victoria privately'],
            'fun'=>['Strawberry picking','Team games','The food','A relaxed day out'],
        ];
        $labels=['attendance'=>'Attendance','drink'=>'Drink','diet'=>'Dietary requirements','fun'=>'Looking forward to'];
        $lines=[];
        foreach($options as $field=>$allowed){
            $value=$answer[$field]??'';
            if(!is_string($value)||($value!==''&&!in_array($value,$allowed,true))||($field==='attendance'&&$value===''))throw new \DomainException('Choose an available answer for the outing poll.');
            if($value!=='')$lines[]=$labels[$field].': '.$value;
        }
        foreach(['drink_detail'=>'Drink preference','diet_detail'=>'Dietary notes'] as $field=>$label){
            $value=$answer[$field]??'';
            if(!is_string($value)||!preg_match('/\A.{0,500}\z/us',$value))throw new \DomainException('Keep each note under 500 characters.');
            $value=trim($value);
            if($field==='drink_detail'&&($answer['drink']??'')==='Something else'&&$value==='')throw new \DomainException('Please add your drink preference.');
            if($value!==''&&($field==='drink_detail'?in_array($answer['drink']??'',['Juice','Soft drink','Something else'],true):($answer['diet']??'')==='Yes'))$lines[]=$label.': '.$value;
        }
        return implode("\n",$lines);
    }
    public function respond(int $actor,array $body,string $session):void{
        $key=$this->token((string)($body['request_key']??''));$id=(int)($body['recipient_id']??0);$action=(string)($body['action']??'');$message=trim((string)($body['message']??''));
        $this->db->beginTransaction();try{
            $d=$this->detail($actor,$id,true);$prior=$this->rows('SELECT actor_id,recipient_id FROM portal_ack_events WHERE request_key=?',[$key]);
            if($d['withdrawn'])throw new \DomainException('This acknowledgment was withdrawn. Its response history is read-only.');
            if($d['release_state']!=='released'||!(int)$d['schedule_active'])throw new \DomainException('This acknowledgment has not been released.');
            if($prior){if((int)$prior[0]['actor_id']!==$actor||(int)$prior[0]['recipient_id']!==$id)throw new \DomainException('Invalid repeated request.');$this->db->commit();return;}
            if(array_key_exists('expected_event',$body)){
                $turns=array_values(array_filter($d['events'],static fn($v)=>in_array($v['event_type'],['clarify','reply','explained_personally'],true)));
                $last=$turns?end($turns):null;
                if((int)($last['id']??0)!==(int)$body['expected_event']||$d['status']==='acknowledged')throw new \DomainException('This conversation changed. Reopen the latest message.');
                if($action==='reply'||($action==='thread_later'&&$d['status']==='clarification')){
                    if($d['status']!=='clarification'||(int)$d['sender_id']!==$actor)throw new \DomainException('Only the instruction sender may respond to this question.');
                    $this->owner($actor);
                }elseif(!in_array($action,['acknowledge','clarify','thread_later'],true)||$d['status']!=='pending'||(int)$d['employee_id']!==$actor)throw new \DomainException('This is not your turn to respond.');
                if($action==='thread_later'){
                    if(!$last)throw new \DomainException('No clarification message to defer.');
                    // A delivery receipt, not a response, notification, or performance event.
                    $this->db->prepare("INSERT INTO portal_ack_events(recipient_id,actor_id,event_type,message,request_key,created_at,notification_delivered_at,evidence_recorded_at) VALUES(?,?,'thread_deferred','Deferred to Acknowledgments',?,?,?,?) ON DUPLICATE KEY UPDATE id=id")->execute([$id,$actor,'ack-later-'.$last['id'],$this->now(),$this->now(),$this->now()]);
                    $this->db->commit();return;
                }
            }
            if(in_array($action,['image_opened','image_understood','image_unclear','answer','answer_received','answer_unclear','answer_reply'],true)){
                $employee=(int)$d['employee_id']===$actor;
                if(in_array($action,['image_opened','image_understood','image_unclear','answer'],true)){
                    if(!$employee)throw new \DomainException('Only the recipient can record this response.');
                    if($action==='answer'){
                        if(!$d['question']||$message===''||strlen($message)>6000)throw new \DomainException('Type an answer to the question (up to 6,000 bytes).');
                        if($d['question']==='Berry Good Times | RSVP v1'){
                            if($d['status']!=='pending')throw new \DomainException('Your RSVP has already been recorded or is no longer available.');
                            $message=self::berryRsvp($message);
                            $this->db->prepare("UPDATE portal_ack_recipients SET status='acknowledged',acknowledged_at=?,session_reference=? WHERE id=?")->execute([$this->now(),hash('sha256',$session),$id]);
                        }
                    }else{
                        if(!$d['image_type'])throw new \DomainException('No image is attached.');
                        if($action!=='image_opened'&&!$this->rows("SELECT id FROM portal_ack_events WHERE recipient_id=? AND event_type='image_opened' LIMIT 1",[$id]))throw new \DomainException('View the image first.');
                        $message=['image_opened'=>'Opened the image','image_understood'=>'Confirmed image understood','image_unclear'=>'Needs clarification about the image'][$action];
                    }
                }else{
                    $this->owner($actor);
                    if((int)$d['sender_id']!==$actor)throw new \DomainException('Only the instruction sender can respond to this answer.');
                    if(!$this->rows("SELECT id FROM portal_ack_events WHERE recipient_id=? AND event_type='answer' LIMIT 1",[$id]))throw new \DomainException('There is no answer to respond to yet.');
                    if($action==='answer_reply'&&($message===''||strlen($message)>6000))throw new \DomainException('Type your reply (up to 6,000 bytes).');
                    if($action!=='answer_reply')$message=$action==='answer_received'?'Answer acknowledged':'I don’t understand the answer. Please clarify.';
                }
                $this->event($id,$actor,$action,$message,$key);
                // Thread messages are private to this record, not a dashboard feed or KPI.
                $this->db->prepare('UPDATE portal_ack_events SET notification_delivered_at=?,evidence_recorded_at=? WHERE request_key=?')->execute([$this->now(),$this->now(),$key]);
                $this->db->commit();return;
            }
            if($d['question']==='Berry Good Times | RSVP v1'&&in_array($action,['acknowledge','clarify','reply','explained_personally'],true))throw new \DomainException('Please use the outing RSVP choices.');
            if($d['status']==='acknowledged')throw new \DomainException('Completed acknowledgments cannot be edited. Send a revised instruction instead.');
            if(in_array($action,['acknowledge','clarify'],true)){
                if((int)$d['employee_id']!==$actor)throw new \DomainException('Only the assigned employee may respond.');
                if($action==='acknowledge'){
                    if(($body['understood']??false)!==true)throw new \DomainException('Confirm that you read and understood the instruction.');
                    $this->db->prepare("UPDATE portal_ack_recipients SET status='acknowledged',acknowledged_at=?,session_reference=? WHERE id=?")->execute([$this->now(),hash('sha256',$session),$id]);$message='Employee read and understood instruction version '.$d['version'];
                }else{
                    if($message===''||strlen($message)>6000)throw new \DomainException('Explain what you do not understand (up to 6,000 characters).');
                    $this->db->prepare("UPDATE portal_ack_recipients SET status='clarification' WHERE id=?")->execute([$id]);
                }
            }elseif(in_array($action,['reply','explained_personally'],true)){
                $this->owner($actor);if($message===''||strlen($message)>6000)throw new \DomainException('Enter the clarification or personal explanation.');
                $this->db->prepare("UPDATE portal_ack_recipients SET status='pending' WHERE id=?")->execute([$id]);
            }else throw new \DomainException('Unknown response.');
            $this->event($id,$actor,$action,$message,$key);$this->db->commit();
        }catch(\Throwable $e){if($this->db->inTransaction())$this->db->rollBack();throw $e;}
    }
    /** Lightweight, read-only delivery check. Opening a dialog never consumes a message. */
    public function threadPrompt(int $actor,int $event=0):?array{
        $user=$this->actor($actor);
        $args=[$actor];$target="(r.employee_id=? AND r.status='pending' AND v.event_type IN ('reply','explained_personally'))";
        if($user['role_key']==='owner_admin'){$target.=" OR (i.sender_id=? AND r.status='clarification' AND v.event_type='clarify')";$args[]=$actor;}
        if($event>0)$args[]=$event;
        $rows=$this->rows("SELECT v.id event_id,r.id recipient_id,v.event_type FROM portal_ack_recipients r JOIN portal_ack_instructions i ON i.id=r.instruction_id JOIN portal_ack_events v ON v.id=(SELECT t.id FROM portal_ack_events t WHERE t.recipient_id=r.id AND t.event_type IN ('clarify','reply','explained_personally') ORDER BY t.id DESC LIMIT 1) WHERE i.release_state='released' AND r.schedule_active=1 AND ($target) AND NOT EXISTS(SELECT 1 FROM portal_ack_events later WHERE later.request_key=CONCAT('ack-later-',v.id))".($event>0?' AND v.id=?':'')." ORDER BY v.id LIMIT 1",$args);
        return $rows[0]??null;
    }
    public function popup(int $actor,array $snoozed=[],int $prefer=0):?array{
        $this->actor($actor);
        if(count($snoozed)>1000)throw new \DomainException('Too many deferred notices.');
        foreach($snoozed as $id)if(!is_int($id)||$id<1)throw new \DomainException('Invalid deferred notice.');
        $exclude=$snoozed?' AND r.id NOT IN ('.implode(',',array_fill(0,count($snoozed),'?')).')':'';
        // Once management has replied, show the conversation instead of a generic instruction.
        $exclude.=" AND NOT EXISTS(SELECT 1 FROM portal_ack_events t WHERE t.recipient_id=r.id AND t.event_type IN ('reply','explained_personally'))";
        // Released outing RSVP takes priority over older unopened notices; explicit snooze still wins.
        $priority="(COALESCE(m.question,'')='Berry Good Times | RSVP v1') DESC,".($prefer>0?'(r.id=?) DESC,':'');
        $args=array_merge([$actor],$snoozed);if($prefer>0)$args[]=$prefer;
        $rows=$this->rows("SELECT r.id,i.title,i.message_html,i.deadline,i.required,m.question,m.image_type FROM portal_ack_recipients r JOIN portal_ack_instructions i ON i.id=r.instruction_id LEFT JOIN portal_ack_material m ON m.instruction_id=i.id WHERE r.employee_id=? AND r.status='pending' AND i.notify_immediately=1 AND i.release_state='released' AND r.schedule_active=1".$exclude." ORDER BY ".$priority."COALESCE(i.released_at,i.created_at) DESC,r.id DESC LIMIT 1",$args);return $rows[0]??null;
    }
    /** Row lock serializes the worker, cancellation, edits and Send Now. */
    private function releaseLocked(array $instruction):void{
        $id=(int)$instruction['id'];
        $this->db->prepare("UPDATE portal_ack_instructions SET release_state='released',released_at=?,schedule_revision=schedule_revision+1 WHERE id=?")->execute([$this->now(),$id]);
        foreach($this->rows('SELECT id FROM portal_ack_recipients WHERE instruction_id=? AND schedule_active=1',[$id]) as $r){
            $this->event((int)$r['id'],(int)$instruction['sender_id'],'assigned','Scheduled instruction released','release-'.$r['id']);
        }
    }
    public function releaseDue():int{
        $count=0;
        foreach($this->rows("SELECT id FROM portal_ack_instructions WHERE release_state='scheduled' AND scheduled_at<=? ORDER BY scheduled_at LIMIT 200",[$this->now()]) as $candidate){
            $this->db->beginTransaction();try{
                $r=$this->rows('SELECT * FROM portal_ack_instructions WHERE id=? FOR UPDATE',[$candidate['id']])[0];
                if($r['release_state']==='scheduled'&&$r['scheduled_at']<=$this->now()){$this->releaseLocked($r);$count++;}
                $this->db->commit();
            }catch(\Throwable $e){if($this->db->inTransaction())$this->db->rollBack();throw $e;}
        }
        return $count;
    }
    public function schedule(int $actor,array $body):array{
        $this->owner($actor);$key=$this->token((string)($body['request_key']??''));$id=(int)($body['instruction_id']??0);$action=$body['operation']??'edit';
        $this->db->beginTransaction();try{
            $rows=$this->rows('SELECT * FROM portal_ack_instructions WHERE id=? FOR UPDATE',[$id]);if(!$rows)throw new \DomainException('Instruction unavailable.');$i=$rows[0];
            $prior=$this->rows('SELECT e.actor_id,r.instruction_id FROM portal_ack_events e JOIN portal_ack_recipients r ON r.id=e.recipient_id WHERE e.request_key=?',[$key]);
            if($prior){if((int)$prior[0]['actor_id']!==$actor||(int)$prior[0]['instruction_id']!==$id)throw new \DomainException('Invalid repeated request.');$this->db->commit();return ['instruction_id'=>$id,'duplicate'=>true];}
            if($i['release_state']!=='scheduled'||$i['scheduled_at']<=$this->now())throw new \DomainException('This schedule has reached its release time or is no longer editable. Refresh the list.');
            if((int)($body['schedule_revision']??-1)!==(int)$i['schedule_revision'])throw new \DomainException('The schedule changed. Refresh before editing.');
            $before=$i;
            if($action==='cancel')$this->db->prepare("UPDATE portal_ack_instructions SET release_state='cancelled',schedule_revision=schedule_revision+1 WHERE id=?")->execute([$id]);
            elseif($action==='send_now')$this->releaseLocked($i);
            elseif($action==='edit'){
                [$scheduled,$deadline]=$this->timing($body);
                $title=trim((string)($body['title']??''));$html=self::sanitize((string)($body['message_html']??''));if($title===''||strlen($title)>190||trim(strip_tags($html))==='')throw new \DomainException('Enter a title and instruction.');
                $ids=array_values(array_unique(array_filter(array_map('intval',(array)($body['recipients']??[])))));if(!$ids)throw new \DomainException('Select at least one employee.');foreach($ids as $employee)$this->actor($employee);
                $before['recipients']=array_column($this->rows('SELECT employee_id FROM portal_ack_recipients WHERE instruction_id=? AND schedule_active=1',[$id]),'employee_id');
                $this->db->prepare('UPDATE portal_ack_recipients SET schedule_active=0 WHERE instruction_id=?')->execute([$id]);
                foreach($ids as $employee){$name=$this->actor($employee)['full_name'];$this->db->prepare('INSERT INTO portal_ack_recipients(instruction_id,employee_id,employee_name) VALUES(?,?,?) ON DUPLICATE KEY UPDATE schedule_active=1,employee_name=VALUES(employee_name)')->execute([$id,$employee,$name]);}
                $this->db->prepare('UPDATE portal_ack_instructions SET title=?,message_html=?,scheduled_at=?,deadline=?,required=?,notify_immediately=1,schedule_revision=schedule_revision+1 WHERE id=?')->execute([$title,$html,$scheduled??$this->now(),$deadline,empty($body['required'])?0:1,$id]);
                Material::save($this->db,$id,$body);
                if(!$scheduled)$this->releaseLocked($i);
            }else throw new \DomainException('Unknown schedule action.');
            $recipients=$this->rows('SELECT id FROM portal_ack_recipients WHERE instruction_id=?',[$id]);
            $after=$this->rows('SELECT * FROM portal_ack_instructions WHERE id=?',[$id])[0];$after['recipients']=array_column($this->rows('SELECT employee_id FROM portal_ack_recipients WHERE instruction_id=? AND schedule_active=1',[$id]),'employee_id');
            foreach($recipients as $n=>$r)$this->event((int)$r['id'],$actor,'schedule_'.$action,json_encode(['before'=>$before,'after'=>$after],JSON_UNESCAPED_UNICODE),$n===0?$key:self::uuid());
            $this->db->commit();return ['instruction_id'=>$id,'duplicate'=>false];
        }catch(\Throwable $e){if($this->db->inTransaction())$this->db->rollBack();throw $e;}
    }
}
