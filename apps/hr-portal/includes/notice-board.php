<?php
declare(strict_types=1);

require_once __DIR__.'/timed-quiz.php';

// Keep the HR application and the portal SSO bridge on separate connections.
// All stored wall times are CAT, including scheduled publication.
final class HrNoticeBoard
{
    use HrTimedQuiz;
    private PDO $db;
    private int $uid;
    private int $employee;
    private bool $admin;
    private ?PDO $driverPortal;

    public function __construct(PDO $db, array $user, ?PDO $driverPortal=null)
    {
        $this->db = $db;
        $this->driverPortal=$driverPortal;
        $this->uid = (int)($user['id'] ?? 0);
        $this->employee = (int)($user['emp_id'] ?? 0);
        $this->admin = !$driverPortal && ($user['role'] ?? '') === 'admin';
        $this->checkUser();
    }

    private function query(string $sql, array $params = []): PDOStatement
    {
        $stmt = $this->db->prepare($sql);
        $stmt->execute($params);
        return $stmt;
    }

    // A driver can be a direct recipient without gaining an HR sign-in.
    // Bind both identities at enrolment. Phone numbers are not login identifiers here.
    public static function installDriverDirectory(PDO $db): void
    {
        $db->exec("CREATE TABLE IF NOT EXISTS hr_board_direct_drivers (
            employee_id INT UNSIGNED PRIMARY KEY,
            portal_id INT UNSIGNED NOT NULL UNIQUE,
            email_digest CHAR(64) NOT NULL,
            enabled TINYINT NOT NULL DEFAULT 1,
            created_at DATETIME NOT NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
    }

    private function driverEmployee(): int
    {
        $stmt=$this->driverPortal->prepare("SELECT e.id,e.full_name,e.email FROM ops_employees e
            JOIN ops_roles r ON r.id=e.role_id JOIN delivery_driver_profiles d ON d.employee_id=e.id
            WHERE e.id=? AND e.status='active' AND r.role_key='delivery_driver' AND d.active=1
            AND NOT EXISTS(SELECT 1 FROM employee_user_links WHERE portal_user_id=e.id AND active=1)");
        $stmt->execute([$this->uid]);
        $driver=$stmt->fetch(PDO::FETCH_ASSOC);
        if (!$driver) throw new DomainException('Driver notices unavailable.');
        $email=strtolower(trim((string)$driver['email']));
        if (!filter_var($email,FILTER_VALIDATE_EMAIL)) throw new DomainException('Driver notices unavailable.');
        $entry=$this->query("SELECT e.id,e.first_name FROM hr_board_direct_drivers a JOIN employees e ON e.id=a.employee_id
            WHERE a.portal_id=? AND a.email_digest=? AND a.enabled=1 AND e.status='active'
            AND LOWER(TRIM(e.email))=? AND NOT EXISTS (SELECT 1 FROM users u WHERE u.employee_id=e.id)",
            [$this->uid,hash('sha256',$email),$email])->fetch(PDO::FETCH_ASSOC);
        if (!$entry || strcasecmp(strtok(trim($driver['full_name']),' '),strtok(trim($entry['first_name']),' '))!==0)
            throw new DomainException('Driver notices unavailable.');
        return (int)$entry['id'];
    }

    private function checkUser(): void
    {
        if ($this->driverPortal) {
            $id=$this->driverEmployee();
            if ($this->employee && $this->employee!==$id) throw new DomainException('Your notice access changed.');
            $this->employee=$id;
            return;
        }
        $sql = $this->admin
            ? "SELECT id FROM users WHERE id=? AND role='admin' AND active=1"
            : "SELECT u.id FROM users u JOIN employees e ON e.id=u.employee_id
               WHERE u.id=? AND u.role='employee' AND u.active=1 AND e.id=? AND e.status='active'";
        if (!$this->query($sql, $this->admin ? [$this->uid] : [$this->uid,$this->employee])->fetchColumn()) {
            throw new DomainException('Your HR access has changed. Please sign in again.');
        }
    }

    // Only HR administration initializes storage. Dashboard reads never perform DDL.
    public function initialize(): void
    {
        if (!$this->admin) throw new DomainException('HR administration required.');
        $this->db->exec("CREATE TABLE IF NOT EXISTS hr_board_notices (
            id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY, author INT UNSIGNED NOT NULL,
            kind VARCHAR(16) NOT NULL, title VARCHAR(160) NOT NULL, message TEXT NOT NULL,
            audience VARCHAR(190) NOT NULL, content MEDIUMTEXT NOT NULL,
            created_at DATETIME NOT NULL, publish_at DATETIME NOT NULL, due_at DATETIME NULL,
            withdrawn_at DATETIME NULL, withdrawn_by INT UNSIGNED NULL,
            INDEX (withdrawn_at,publish_at)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
        $this->db->exec("CREATE TABLE IF NOT EXISTS hr_board_recipients (
            notice_id INT UNSIGNED NOT NULL, employee_id INT UNSIGNED NOT NULL,
            attempts MEDIUMTEXT NOT NULL, completed_at DATETIME NULL,
            PRIMARY KEY (notice_id,employee_id), INDEX (employee_id,completed_at),
            FOREIGN KEY (notice_id) REFERENCES hr_board_notices(id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
        self::installDriverDirectory($this->db);
        $this->initializeQuizzes();
    }

    private static function now(): string
    {
        return (new DateTimeImmutable('now',new DateTimeZone('Africa/Windhoek')))->format('Y-m-d H:i:s');
    }

    private static function time($s): ?string
    {
        if ($s === '' || $s === null) return null;
        $dt = is_string($s) ? DateTimeImmutable::createFromFormat('!Y-m-d\TH:i',$s,new DateTimeZone('Africa/Windhoek')) : false;
        if (!$dt || $dt->format('Y-m-d\TH:i') !== $s) throw new InvalidArgumentException('Check the date and time.');
        return $dt->format('Y-m-d H:i:s');
    }

    private static function text($s,int $max): string
    {
        if (!is_string($s) || trim($s)==='' || mb_strlen($s)>$max) throw new InvalidArgumentException('Check the text fields and their lengths.');
        return trim($s);
    }

    private static function options($values): array
    {
        if (!is_array($values) || count($values)<2 || count($values)>20) throw new InvalidArgumentException('Use 2 to 20 choices.');
        $options = array_map(fn($s)=>self::text($s,500),array_values($values));
        if (count(array_unique($options))!==count($options)) throw new InvalidArgumentException('Each choice must be different.');
        return $options;
    }

    private static function number($value,int $min,int $max): int
    {
        if (!is_int($value) || $value<$min || $value>$max) throw new InvalidArgumentException('Check the selection or number.');
        return $value;
    }

    private function staff(): array
    {
        $staff=$this->query("SELECT e.id, CONCAT(e.first_name,' ',e.last_name) AS name,
            COALESCE(e.emp_number,'') AS code, TRIM(COALESCE(e.department,'')) AS department
            FROM employees e WHERE e.status='active' AND EXISTS
            (SELECT 1 FROM users u WHERE u.employee_id=e.id AND u.role='employee' AND u.active=1)
            ORDER BY e.first_name,e.last_name,e.id")->fetchAll(PDO::FETCH_ASSOC);
        $drivers=$this->query("SELECT e.id,CONCAT(e.first_name,' ',e.last_name) AS name FROM hr_board_direct_drivers a
            JOIN employees e ON e.id=a.employee_id WHERE a.enabled=1 AND e.status='active'
            AND a.email_digest=SHA2(LOWER(TRIM(e.email)),256)
            AND NOT EXISTS (SELECT 1 FROM users u WHERE u.employee_id=e.id)
            ORDER BY e.first_name,e.last_name,e.id")->fetchAll(PDO::FETCH_ASSOC);
        foreach ($drivers as $driver) {
            $staff[]=$driver+['department'=>'','code'=>'Delivery driver','directOnly'=>true];
        }
        return $staff;
    }

    private function create(array $in,string $now): void
    {
        $kind = $in['kind'] ?? '';
        if (!in_array($kind,['Task','Announcement','Choice','Quiz'],true)) throw new InvalidArgumentException('Select a notice type.');
        $title = self::text($in['title']??null,95);
        $message = self::text($in['body']??null,1600);
        $publish = self::time($in['release']??'') ?? $now;
        $due = self::time($in['due']??'');
        if ($publish<$now || ($due && $due<=$publish)) throw new InvalidArgumentException('Check that publication is in the future and before the deadline.');
        $content = [];
        if ($kind==='Choice') $content['options']=self::options($in['options']??null);
        if ($kind==='Quiz') {
            $content=self::quizContent($in);
            if (!empty($in['adminNote'])) $content['adminNote']=self::text($in['adminNote'],1200);
            if (!empty($content['seconds']) && $this->query("SELECT id FROM hr_board_notices WHERE kind='Quiz' AND title=? AND withdrawn_at IS NULL FOR UPDATE",[$title])->fetchColumn())
                throw new DomainException('This quiz is already on the board.');
        }
        // Freeze the audience at creation. Later hires never inherit previous notices.
        $to=$in['who']??'';
        $targets=[];
        foreach ($this->staff() as $person) {
            if (!empty($person['directOnly']) && $to!=='employee:'.$person['id']) continue;
            if ($to==='all') $label='All staff';
            elseif ($to==='employee:'.$person['id']) $label=$person['name'];
            elseif ($person['department']!=='' && $to==='department:'.$person['department']) $label=$person['department'];
            else continue;
            $targets[]=(int)$person['id'];
        }
        if (!$targets) throw new InvalidArgumentException('No active HR employee accounts match that selection.');
        if (isset($in['expectedAudience'])) {
            $expected=$in['expectedAudience'];
            if (!is_array($expected)) throw new InvalidArgumentException('Check recipients.');
            sort($expected);sort($targets);
            if ($targets!==$expected) throw new DomainException('The audience changed. Check eligible employees again.');
        }
        $this->query('INSERT INTO hr_board_notices (author,kind,title,message,audience,content,created_at,publish_at,due_at) VALUES (?,?,?,?,?,?,?,?,?)',
            [$this->uid,$kind,$title,$message,$label,json_encode($content,JSON_THROW_ON_ERROR),$now,$publish,$due]);
        $id=(int)$this->db->lastInsertId();
        $add=$this->db->prepare("INSERT INTO hr_board_recipients (notice_id,employee_id,attempts) VALUES (?,?,'[]')");
        foreach ($targets as $target) $add->execute([$id,$target]);
    }

    private function respond(array $in,string $now): void
    {
        // Serialize with withdrawal and reject stale tabs before counting an attempt.
        $id=self::number($in['id']??null,1,PHP_INT_MAX);
        $row=$this->query("SELECT n.kind,n.content,r.attempts FROM hr_board_notices n
            JOIN hr_board_recipients r ON r.notice_id=n.id
            WHERE n.id=? AND r.employee_id=? AND r.completed_at IS NULL AND n.withdrawn_at IS NULL
            AND n.publish_at<=? FOR UPDATE",[$id,$this->employee,$now])->fetch(PDO::FETCH_ASSOC);
        if (!$row) throw new DomainException('This notice is no longer pending. Refresh the board.');
        $history=json_decode($row['attempts'],true,512,JSON_THROW_ON_ERROR);
        if (($in['version']??null)!==count($history)) throw new DomainException('A response has already been saved. Refresh the board.');
        $content=json_decode($row['content'],true,512,JSON_THROW_ON_ERROR);
        if (!empty($content['seconds'])) throw new DomainException('Use Start Quiz for a timed quiz.');
        $attempt=['at'=>$now];
        $done=true;
        $picks=$in['picks']??null;
        $questions=$content['questions']??(isset($content['options'])?[$content]:[]);
        if (!is_array($picks) || count($picks)!==count($questions)) throw new InvalidArgumentException('Select an answer for every question.');
        $right=0;
        foreach ($questions as $i=>$q) {
            $v=self::number($picks[$i]??null,0,count($q['options'])-1);
            $attempt['picks'][]=$v;
            if ($v===($q['correct']??null)) $right++;
        }
        if ($row['kind']==='Quiz') {
            $attempt['score']=intdiv($right*100,count($questions));
            $done=$attempt['score']>=$content['pass'] || count($history)+1>=$content['limit'];
        }
        $history[]=$attempt;
        $this->query('UPDATE hr_board_recipients SET attempts=?, completed_at=? WHERE notice_id=? AND employee_id=?',
            [json_encode($history,JSON_THROW_ON_ERROR),$done?$now:null,$id,$this->employee]);
    }

    public function change(array $in): void
    {
        $this->db->beginTransaction();
        try {
            $this->checkUser();
            $action=$in['action']??'';
            $now=self::now();
            if ($this->admin && $action==='create') $this->create($in,$now);
            elseif ($this->admin && $action==='reveal') $this->revealQuiz($in);
            elseif ($this->admin && in_array($action,['draft','release_draft'],true)) $this->editDraft($in,$now);
            elseif (!$this->admin && in_array($action,['opened','reservePopup','shownPopup'],true)) $this->quizActivity($in);
            elseif (!$this->admin && in_array($action,['start','answer','finish','reflect'],true)) $this->timedChange($in);
            elseif (!$this->admin && $action==='respond') $this->respond($in,$now);
            elseif ($this->admin && in_array($action,['withdraw','publish'],true)) {
                $id=self::number($in['id']??null,1,PHP_INT_MAX);
                $stmt=$action==='withdraw'
                    ? $this->query('UPDATE hr_board_notices SET withdrawn_at=?,withdrawn_by=? WHERE id=? AND withdrawn_at IS NULL',[$now,$this->uid,$id])
                    : $this->query('UPDATE hr_board_notices SET publish_at=? WHERE id=? AND withdrawn_at IS NULL AND publish_at>?',[$now,$id,$now]);
                if (!$stmt->rowCount()) throw new DomainException('This notice changed. Refresh the board.');
            } else throw new DomainException('You cannot perform this action.');
            $this->db->commit();
        } catch (Throwable $e) {
            if ($this->db->inTransaction()) $this->db->rollBack();
            throw $e;
        }
    }

    public function view(bool $popup=false): array
    {
        $now=self::now();
        $nowMs=self::clockMs();
        $result=['admin'=>$this->admin,'items'=>[],'now'=>$now,'nowMs'=>$nowMs];
        if ($popup && $this->admin) return $result;
        if (!$this->admin && !$this->query("SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE()
             AND table_name='hr_board_recipients'")->fetchColumn()) return $result;
        if ($this->admin) {
            $result['staff']=$this->staff();
            $result['drafts']=$this->drafts();
        }
        $where='n.withdrawn_at IS NULL';
        $args=[];
        if (!$this->admin) {
            $where.=' AND r.employee_id=?';$args[]=$this->employee;
            if ($popup) {$where.=' AND n.publish_at<=? AND (r.completed_at IS NULL OR r.completed_at>?)';$args[]=$now;$args[]=$now;}
        }
        $rows=$this->query("SELECT n.id,n.kind,n.title,n.message,n.audience,n.content,n.publish_at,n.due_at,
            a.opened_at,a.reminder_at,a.shown_at,a.reserved_until,
            r.employee_id,r.completed_at,r.attempts,CONCAT(e.first_name,' ',e.last_name) AS name
            FROM hr_board_notices n JOIN hr_board_recipients r ON n.id=r.notice_id
            LEFT JOIN hr_board_quiz_activity a ON a.notice_id=r.notice_id AND a.employee_id=r.employee_id
            LEFT JOIN employees e ON e.id=r.employee_id WHERE $where
            ORDER BY n.publish_at DESC,n.id DESC,e.first_name,r.employee_id",$args);
        $items=[];
        while ($row=$rows->fetch(PDO::FETCH_ASSOC)) {
            $id=(int)$row['id'];
            if (!isset($items[$id])) {
                $scheduled=$row['publish_at']>$now;
                $items[$id]=['id'=>$id,'title'=>$row['title'],'kind'=>$row['kind'],'release'=>$row['publish_at'],'scheduled'=>$scheduled];
                if (!$this->admin && $scheduled) continue;
                $items[$id]+=['body'=>$row['message'],'due'=>$row['due_at']];
                $content=json_decode($row['content'],true,512,JSON_THROW_ON_ERROR);
                if ($popup) {
                    if (!empty($content['seconds'])) {
                        // Never interrupt a running attempt, including an auto-submit scheduled for later.
                        $last=max($row['opened_at']??'', $row['shown_at']??'');
                        if ($row['attempts']!=='[]' || $row['completed_at'] || $row['reserved_until']>$now ||
                            ($last!=='' && $last>=($row['reminder_at']??''))) {
                            unset($items[$id]);
                        } else {
                            $items[$id]['timedInvite']=true;
                            $items[$id]['reminder']=$row['reminder_at'];
                        }
                    }
                    continue;
                }
                if (isset($content['previousId'])) {
                    $items[$id]['previousId']=$content['previousId'];
                    if ($this->admin) $items[$id]['previousResults']=$this->previousResults($content['previousId']);
                }
                if (!$this->admin && !empty($content['seconds'])) {
                    $items[$id]+=['seconds'=>$content['seconds'],'limit'=>$content['limit'],'count'=>count($content['questions'])];
                } else {
                    if (!$this->admin) unset($content['adminNote']);
                    if (!$this->admin) foreach ($content['questions']??[] as $k=>$q) unset($content['questions'][$k]['correct'],$content['questions'][$k]['note']);
                    $items[$id]+=$content;
                }
                if ($this->admin) $items[$id]['audience']=$row['audience'];
            }
            if ($popup) continue;
            $response=!empty($content['seconds'])?$this->timedResponse($row,$content,$nowMs):
                ['done'=>$row['completed_at'],'tries'=>json_decode($row['attempts'],true,512,JSON_THROW_ON_ERROR)];
            if ($this->admin && !empty($content['seconds'])) {
                $response+=['openedAt'=>$row['opened_at'],'shownAt'=>$row['shown_at'],'reminderAt'=>$row['reminder_at']];
            }
            if ($this->admin) $items[$id]['people'][]=['employeeId'=>(int)$row['employee_id'],'name'=>$row['name']?:'Former employee']+$response;
            else $items[$id]+=$response;
        }
        // Link only announcements already visible to this user to the original quiz.
        foreach ($items as $item) {
            $quizId=$item['quizResult']['quizId']??null;
            if ($quizId && isset($items[$quizId]) && ($this->admin || !empty($items[$quizId]['done'])))
                $items[$quizId]['publishedResult']=$item['quizResult'];
        }
        if ($this->admin) {
            foreach ($this->query('SELECT quiz_id,announcement_id FROM hr_board_quiz_reveals') as $link) {
                if (isset($items[$link['quiz_id']])) $items[$link['quiz_id']]['announcementId']=(int)$link['announcement_id'];
            }
        }
        if ($this->admin) foreach ($items as $id=>$item) {
            if (empty($item['seconds'])) continue;
            $items[$id]['standings']=self::standings($item['people']);
            if (!$item['scheduled'] && empty($item['announcementId']) && $items[$id]['standings']['complete'])
                $items[$id]['review']=self::reviewHash($item['questions'],$item['people']);
            // The dashboard and live polling return counts only. Individual review is a separate HR read.
            foreach ($item['people'] as $index=>$person) {
                foreach ($person['responses']??[] as $k=>$choice) {
                    if ($choice===null) continue;
                    $items[$id]['feedback'][$k][$choice]=($items[$id]['feedback'][$k][$choice]??0)+1;
                }
                unset($items[$id]['people'][$index]['responses']);
            }
        }
        $result['items']=array_values($items);
        return $result;
    }
}
