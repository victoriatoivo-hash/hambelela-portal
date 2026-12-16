<?php
declare(strict_types=1);

trait HrTimedQuiz
{
    private static function clockMs(): int
    {
        return (int)floor(microtime(true)*1000);
    }

    private static function wall(int $ms): string
    {
        return (new DateTimeImmutable('@'.intdiv($ms,1000)))->setTimezone(new DateTimeZone('Africa/Windhoek'))->format('Y-m-d H:i:s');
    }

    public static function installQuizActivity(PDO $db): void
    {
        $db->exec("CREATE TABLE IF NOT EXISTS hr_board_quiz_activity (
            notice_id INT UNSIGNED NOT NULL, employee_id INT UNSIGNED NOT NULL,
            reminder_at DATETIME NULL, shown_at DATETIME NULL, opened_at DATETIME NULL,
            reserved_until DATETIME NULL, reservation CHAR(64) NULL,
            PRIMARY KEY (notice_id,employee_id),
            FOREIGN KEY (notice_id,employee_id) REFERENCES hr_board_recipients(notice_id,employee_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
    }

    // An invitation, its visible pop-up, opening in HR and starting are separate events.
    private function quizActivity(array $in): void
    {
        $id=self::number($in['id']??null,1,PHP_INT_MAX);
        $recipient=[$id,$this->employee];
        $row=$this->query("SELECT n.content,n.publish_at,r.completed_at,r.attempts FROM hr_board_notices n
            JOIN hr_board_recipients r ON r.notice_id=n.id WHERE n.id=? AND r.employee_id=? AND
            n.kind='Quiz' AND n.withdrawn_at IS NULL FOR UPDATE",$recipient)->fetch(PDO::FETCH_ASSOC);
        $now=self::now();
        if (!$row || $row['publish_at']>$now || $row['completed_at'] || $row['attempts']!=='[]' ||
            empty(json_decode($row['content'],true)['seconds'])) throw new DomainException('No pending quiz invitation.');
        $this->query("INSERT INTO hr_board_quiz_activity(notice_id,employee_id) VALUES(?,?)
            ON DUPLICATE KEY UPDATE notice_id=notice_id",$recipient);
        if ($in['action']==='opened') {
            $this->query("UPDATE hr_board_quiz_activity SET opened_at=COALESCE(opened_at,?)
                WHERE notice_id=? AND employee_id=?",array_merge([$now],$recipient));
            return;
        }
        $reservation=$in['reservation']??'';
        if (!is_string($reservation)||!preg_match('/^[a-f0-9]{32}$/D',$reservation)) throw new DomainException('Invalid reservation.');
        $digest=hash('sha256',$reservation);
        if ($in['action']==='reservePopup') {
            $stmt=$this->query("UPDATE hr_board_quiz_activity SET reservation=?,reserved_until=DATE_ADD(?,INTERVAL 15 SECOND)
                WHERE notice_id=? AND employee_id=? AND (reserved_until IS NULL OR reserved_until<=?)
                AND (shown_at IS NULL OR shown_at<reminder_at) AND (opened_at IS NULL OR opened_at<reminder_at)",
                [$digest,$now,$id,$this->employee,$now]);
        } else {
            $stmt=$this->query("UPDATE hr_board_quiz_activity SET shown_at=?,reserved_until=NULL,reservation=NULL
                WHERE notice_id=? AND employee_id=? AND reservation=?",[$now,$id,$this->employee,$digest]);
        }
        if (!$stmt->rowCount()) throw new DomainException('This invitation is no longer waiting.');
    }

    private function initializeQuizzes(): void
    {
        self::installQuizActivity($this->db);
        $this->db->exec("CREATE TABLE IF NOT EXISTS hr_board_quiz_drafts (
            id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY, title VARCHAR(160) NOT NULL UNIQUE,
            payload MEDIUMTEXT NOT NULL, revision INT UNSIGNED NOT NULL, updated_at DATETIME NOT NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
        $this->db->exec("CREATE TABLE IF NOT EXISTS hr_board_quiz_reveals (
            quiz_id INT UNSIGNED PRIMARY KEY, announcement_id INT UNSIGNED NOT NULL UNIQUE,
            winner_id INT UNSIGNED NOT NULL,
            FOREIGN KEY (quiz_id,winner_id) REFERENCES hr_board_recipients(notice_id,employee_id),
            FOREIGN KEY (announcement_id) REFERENCES hr_board_notices(id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
        // Reflection responses are separate from attempts and performance data.
        $this->db->exec("CREATE TABLE IF NOT EXISTS hr_board_reflections (
            notice_id INT UNSIGNED NOT NULL,employee_id INT UNSIGNED NOT NULL,
            choices TEXT NOT NULL, PRIMARY KEY (notice_id,employee_id),
            FOREIGN KEY (notice_id,employee_id) REFERENCES hr_board_recipients(notice_id,employee_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
    }

    private static function quizContent(array $in,bool $draft=false): array
    {
        $out=['pass'=>self::number($in['pass']??80,1,100),'limit'=>self::number($in['limit']??1,1,10)];
        $duration=self::number($in['seconds']??0,0,86400);
        if ($duration) $out['seconds']=$duration;
        foreach (['questions','reflections'] as $field) {
            $questions=$in[$field]??[];
            if (!is_array($questions)||count($questions)>30||($field==='questions'&&!$questions))
                throw new InvalidArgumentException('Use 1 to 30 scored questions and up to 30 optional questions.');
            if ($field==='reflections' && $questions && !$duration)
                throw new InvalidArgumentException('Optional follow-up questions require a timed quiz.');
            foreach ($questions as $q) {
                $opts=self::options($q['options']??null);
                $entry=['title'=>self::text($q['title']??null,220),'options'=>$opts];
                if ($field==='questions') {
                    $entry['correct']=$draft&&!isset($q['correct'])?null:self::number($q['correct']??null,0,count($opts)-1);
                    if (!empty($q['note'])) $entry['note']=self::text($q['note'],600);
                }
                $out[$field][]=$entry;
            }
        }
        return $out;
    }

    private function editDraft(array $in,string $now): void
    {
        $id=self::number($in['draftId']??0,0,PHP_INT_MAX);
        $draft=$id ? $this->query('SELECT * FROM hr_board_quiz_drafts WHERE id=? FOR UPDATE',[$id])->fetch(PDO::FETCH_ASSOC) : null;
        if ($id && (!$draft || (int)$draft['revision']!==($in['revision']??null)))
            throw new DomainException('This draft changed. Refresh before editing it.');
        if ($in['action']==='release_draft') {
            if (!$draft) throw new DomainException('Select a draft.');
            $payload=json_decode($draft['payload'],true,512,JSON_THROW_ON_ERROR);
            $payload['release']=$in['release']??'';
            if (!self::time($payload['release']) || self::time($payload['release'])<=$now)
                throw new InvalidArgumentException('Choose a future publication time in Windhoek.');
            $payload['expectedAudience']=$in['expectedAudience']??[];
            $this->create($payload,$now);
            $this->query('DELETE FROM hr_board_quiz_drafts WHERE id=?',[$id]);
            return;
        }
        $title=self::text($in['title']??null,95);
        if ($this->query("SELECT id FROM hr_board_notices WHERE title=? AND kind='Quiz' AND withdrawn_at IS NULL FOR UPDATE",[$title])->fetchColumn())
            throw new DomainException('A matching quiz already exists. Check the board.');
        $payload=['title'=>$title,'kind'=>'Quiz','body'=>self::text($in['body']??null,1600),
            'who'=>self::text($in['who']??null,190)]+self::quizContent($in,true);
        if (isset($in['adminNote'])) $payload['adminNote']=self::text($in['adminNote'],1200);
        $json=json_encode($payload,JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE);
        if ($id) {
            $this->query('UPDATE hr_board_quiz_drafts SET title=?,payload=?,revision=revision+1,updated_at=? WHERE id=?',[$title,$json,$now,$id]);
        } else {
            $this->query('INSERT INTO hr_board_quiz_drafts(title,payload,updated_at,revision) VALUES(?,?,?,1)',[$title,$json,$now]);
        }
    }

    private function drafts(): array
    {
        $result=[];
        foreach ($this->query('SELECT * FROM hr_board_quiz_drafts ORDER BY id DESC') as $row)
            $result[]=['draftId'=>(int)$row['id'],'revision'=>(int)$row['revision']]+json_decode($row['payload'],true,512,JSON_THROW_ON_ERROR);
        return $result;
    }

    // Save the scored snapshot and its automatic submission time together on
    // every change. At the deadline it is final even with all browsers closed.
    // An explicit submission can move the finish earlier, never later.
    private static function score(array &$run,array $content,int $end): void
    {
        $right=0;
        foreach ($content['questions'] as $i=>$q) if ($run['picks'][$i]===$q['correct']) $right++;
        $run['right']=$right;
        $run['score']=intdiv($right*100,count($content['questions']));
        $run['submittedMs']=$end;
        $run['elapsedMs']=$end-$run['startedMs'];
        $run['at']=self::wall($end);
    }

    private static function running(array $tries,int $now): bool
    {
        $last=end($tries);
        return $last && isset($last['deadlineMs']) && !empty($last['auto']) && $now<$last['deadlineMs'];
    }

    private function timedChange(array $in): void
    {
        $id=self::number($in['id']??null,1,PHP_INT_MAX);
        $row=$this->query("SELECT n.content,n.publish_at,r.attempts,r.completed_at FROM hr_board_notices n
             JOIN hr_board_recipients r ON r.notice_id=n.id WHERE n.id=? AND r.employee_id=?
             AND n.kind='Quiz' AND n.withdrawn_at IS NULL FOR UPDATE",[$id,$this->employee])->fetch(PDO::FETCH_ASSOC);
        // Check time AFTER obtaining the lock. Client clocks never decide eligibility.
        $now=self::clockMs();
        if (!$row || $row['publish_at']>self::wall($now)) throw new DomainException('This quiz is unavailable.');
        $content=json_decode($row['content'],true,512,JSON_THROW_ON_ERROR);
        if (empty($content['seconds'])) throw new DomainException('This quiz has no timer.');
        $history=json_decode($row['attempts'],true,512,JSON_THROW_ON_ERROR);
        $active=self::running($history,$now);
        $action=$in['action'];
        if ($action==='reflect') {
            if ($active || !$row['completed_at'] || empty($content['reflections'])) throw new DomainException('Finish the quiz first.');
            $values=$in['choices']??null;
            if (!is_array($values)||count($values)!==count($content['reflections'])) throw new InvalidArgumentException('Check the optional responses.');
            $answers=[];
            foreach ($content['reflections'] as $k=>$q)
                $answers[]=isset($values[$k]) ? self::number($values[$k],0,count($q['options'])-1) : null;
            if ($this->query('SELECT 1 FROM hr_board_reflections WHERE notice_id=? AND employee_id=?',[$id,$this->employee])->fetchColumn())
                throw new DomainException('Responses already saved.');
            $this->query('INSERT INTO hr_board_reflections (notice_id,employee_id,choices) VALUES(?,?,?)',[$id,$this->employee,json_encode($answers)]);
            return;
        }
        $index=count($history)-($active?1:0);
        if (($in['version']??null)!==$index) throw new DomainException('This attempt has changed. Reopen the quiz.');
        if ($action==='start') {
            if ($active || $row['completed_at'] || $index>=$content['limit']) throw new DomainException('This attempt has already started or ended.');
            $run=['startedMs'=>$now,'deadlineMs'=>$now+1000*$content['seconds'],'auto'=>true,
                'revision'=>0,'picks'=>array_fill(0,count($content['questions']),null)];
        } else {
            if (!$active) throw new DomainException('Time is up or this attempt was submitted.');
            $run=$history[$index];
            if (($in['revision']??null)!==$run['revision']) throw new DomainException('The answers changed in another tab. Reopen the quiz.');
            if ($action==='answer') {
                $i=self::number($in['question']??null,0,count($content['questions'])-1);
                $run['picks'][$i]=self::number($in['choice']??null,0,count($content['questions'][$i]['options'])-1);
                ++$run['revision'];
            } elseif ($action==='finish') {
                $run['auto']=false;
            } else throw new DomainException('Unknown action.');
        }
        self::score($run,$content,$run['auto']?$run['deadlineMs']:$now);
        $history[$index]=$run;
        $complete=$run['score']>=$content['pass']||count($history)>=$content['limit'];
        $this->query('UPDATE hr_board_recipients SET attempts=?,completed_at=? WHERE notice_id=? AND employee_id=?',
            [json_encode($history,JSON_THROW_ON_ERROR),$complete?$run['at']:null,$id,$this->employee]);
    }

    private function timedResponse(array $row,array $content,int $now): array
    {
        $tries=json_decode($row['attempts'],true,512,JSON_THROW_ON_ERROR);
        $active=self::running($tries,$now);
        $done=$active?null:$row['completed_at'];
        $result=[];
        if ($active) {
            $run=array_pop($tries);
            $result['running']=['startedMs'=>$run['startedMs'],'deadlineMs'=>$run['deadlineMs']];
            if (!$this->admin) {
                $result['running']+=['revision'=>$run['revision'],'picks'=>$run['picks']];
                $result['questions']=array_map(static fn($q)=>['title'=>$q['title'],'options'=>$q['options']],$content['questions']);
            }
        }
        if ($done && !empty($content['reflections'])) {
            $saved=$this->query('SELECT choices FROM hr_board_reflections WHERE notice_id=? AND employee_id=?',[$row['id'],$row['employee_id']])->fetchColumn();
            if ($saved===false && !$this->admin) $result['reflections']=$content['reflections'];
            if ($saved!==false && $this->admin) $result['responses']=json_decode($saved,true);
        }
        // Only HR can inspect submitted choices. An active employee still needs
        // their own in-progress choices above to resume after a refresh.
        if (!$this->admin) {
            foreach ($tries as $index=>$attempt) unset($tries[$index]['picks']);
        }
        return $result+['done'=>$done,'tries'=>$tries];
    }

    // Named feedback is read only for the selected employee in HR answer review.
    // Null means the form is still open. A saved array may contain skipped choices.
    public function reviewFeedback(int $id,int $employee): ?array
    {
        if (!$this->admin) throw new DomainException('HR administration required.');
        $row=$this->query("SELECT n.id,n.content,r.employee_id,r.completed_at,r.attempts
            FROM hr_board_notices n JOIN hr_board_recipients r ON r.notice_id=n.id
            WHERE n.id=? AND r.employee_id=? AND n.kind='Quiz' AND n.withdrawn_at IS NULL
            AND n.publish_at<=? AND r.completed_at IS NOT NULL",[$id,$employee,self::now()])->fetch(PDO::FETCH_ASSOC);
        if (!$row) throw new DomainException('Feedback unavailable.');
        $content=json_decode($row['content'],true,512,JSON_THROW_ON_ERROR);
        if (empty($content['seconds']) || empty($content['reflections'])) throw new DomainException('Feedback unavailable.');
        $result=$this->timedResponse($row,$content,self::clockMs());
        if (!$result['done'] || !$result['tries']) throw new DomainException('Feedback unavailable.');
        return $result['responses']??null;
    }

    // Archived attempts are display-only. Never add them to current standings.
    private function previousResults(int $id): array
    {
        $rows=$this->query("SELECT r.employee_id,r.attempts FROM hr_board_recipients r
            JOIN hr_board_notices n ON n.id=r.notice_id WHERE n.id=? AND n.withdrawn_at IS NOT NULL",[$id]);
        $previous=[];
        foreach ($rows as $row) {
            $tries=json_decode($row['attempts'],true,512,JSON_THROW_ON_ERROR);
            if ($tries) {
                $last=end($tries);
                $previous[$row['employee_id']]=['right'=>$last['right'],'elapsedMs'=>$last['elapsedMs']];
            }
        }
        return $previous;
    }

    // Review is bound to the scored questions and original, completed participants.
    // Optional feedback is never part of the decision or the published data.
    private static function reviewHash(array $questions,array $people): string
    {
        $scored=[];
        foreach ($people as $person) {
            $scored[$person['employeeId']]=[$person['name'],$person['done'],$person['tries']];
        }
        ksort($scored);
        return hash('sha256',json_encode([$questions,$scored],JSON_THROW_ON_ERROR));
    }

    private function revealQuiz(array $in): void
    {
        if (!$this->admin || ($in['confirmed']??false)!==true) throw new DomainException('Confirm the winner before publishing.');
        $id=self::number($in['id']??null,1,PHP_INT_MAX);
        $quiz=$this->query("SELECT title,content,publish_at FROM hr_board_notices
            WHERE id=? AND kind='Quiz' AND withdrawn_at IS NULL FOR UPDATE",[$id])->fetch(PDO::FETCH_ASSOC);
        if (!$quiz || $quiz['publish_at']>self::now()) throw new DomainException('This quiz is unavailable.');
        $content=json_decode($quiz['content'],true,512,JSON_THROW_ON_ERROR);
        if (empty($content['seconds'])) throw new DomainException('Select a timed quiz.');
        if ($this->query('SELECT announcement_id FROM hr_board_quiz_reveals WHERE quiz_id=? FOR UPDATE',[$id])->fetchColumn())
            throw new DomainException('These results have already been published.');
        $rows=$this->query("SELECT r.*,CONCAT(e.first_name,' ',e.last_name) name FROM hr_board_recipients r
            LEFT JOIN employees e ON e.id=r.employee_id WHERE r.notice_id=? FOR UPDATE",[$id])->fetchAll(PDO::FETCH_ASSOC);
        $now=self::clockMs();
        $people=[];
        foreach ($rows as $row) {
            $tries=json_decode($row['attempts'],true,512,JSON_THROW_ON_ERROR);
            if (!$row['completed_at'] || !$tries || self::running($tries,$now) || end($tries)['submittedMs']>$now)
                throw new DomainException('Everyone must finish the scored quiz first.');
            $people[]=['employeeId'=>(int)$row['employee_id'],'name'=>$row['name']?:'Former employee','done'=>$row['completed_at'],'tries'=>$tries];
        }
        if (!$people || ($in['review']??null)!==self::reviewHash($content['questions'],$people))
            throw new DomainException('Results changed. Refresh and review the winner again.');
        $rank=self::standings($people);
        $winner=$in['winnerId']??null;
        $index=array_search($winner,$rank['leaderIds'],true);
        if ($index===false) throw new DomainException('Choose a first-place employee.');
        $name=$rank['leaders'][$index];
        $answers=[];
        foreach ($content['questions'] as $q) {
            $answers[]=['question'=>$q['title'],'answer'=>$q['options'][$q['correct']]];
        }
        // A normal HR announcement, limited to the original recipients. No
        // rankings, annotations, individual results or HR identifiers are copied.
        $public=['quizResult'=>['quizId'=>$id,'winner'=>$name,'answers'=>$answers]];
        $date=self::wall($now);
        $this->query("INSERT INTO hr_board_notices (author,kind,title,message,audience,content,created_at,publish_at)
            VALUES (?,'Announcement',?,?,?,?,?,?)",[$this->uid,'Results · '.$quiz['title'],
            'Congratulations to '.$name.' for winning the quiz! Open the results in HR to review the correct answers.',
            'Quiz participants',json_encode($public,JSON_THROW_ON_ERROR),$date,$date]);
        $announcement=(int)$this->db->lastInsertId();
        $this->query("INSERT INTO hr_board_recipients(notice_id,employee_id,attempts)
            SELECT ?,employee_id,'[]' FROM hr_board_recipients WHERE notice_id=?",[$announcement,$id]);
        $this->query("INSERT INTO hr_board_quiz_reveals(quiz_id,announcement_id,winner_id) VALUES (?,?,?)",[$id,$announcement,$winner]);
    }

    private static function standings(array $people): array
    {
        $best=null;
        $leaders=[];
        foreach ($people as $person) {
            foreach ($person['tries'] as $attempt) {
                $rank=[$attempt['right'],-$attempt['elapsedMs']];
                if ($best!==null && $rank<$best) continue;
                if ($best===null || $rank>$best) { $best=$rank; $leaders=[]; }
                $leaders[$person['employeeId']]=$person['name'];
            }
        }
        return ['leaders'=>array_values($leaders),'leaderIds'=>array_keys($leaders),'exactTie'=>count($leaders)>1,
                'complete'=>count(array_filter($people,static fn($p)=>!empty($p['done'])))===count($people)];
    }
}
