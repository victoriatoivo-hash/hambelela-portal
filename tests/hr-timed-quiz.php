<?php
declare(strict_types=1);
// Included only by the isolated board test. Never read production users or keys.
if (PHP_SAPI!=='cli'||!isset($admin,$a,$b,$db)) exit;
function itemFor(HrNoticeBoard $board,int $id): array {
    foreach($board->view()['items'] as $item) if ($item['id']===$id) return $item;
    throw new RuntimeException('Test notice not found');
}
function fixtureTime(PDO $db,int $id,int $employee,int $elapsed,bool $finish=true): void {
    $read=$db->prepare('SELECT attempts FROM hr_board_recipients WHERE notice_id=? AND employee_id=?');
    $read->execute([$id,$employee]);
    $history=json_decode($read->fetchColumn(),true,512,JSON_THROW_ON_ERROR);
    $run=&$history[0];
    if ($finish) {
        $run['startedMs']=$run['submittedMs']-$elapsed;
        $run['elapsedMs']=$elapsed;
        $run['deadlineMs']=$run['startedMs']+120000;
    } else {
        $run['startedMs']=(int)(microtime(true)*1000)-$elapsed;
        $run['deadlineMs']=$run['startedMs']+120000;
        $run['submittedMs']=$run['deadlineMs'];
        $run['at']=gmdate('Y-m-d H:i:s',intdiv($run['deadlineMs'],1000)+7200);
    }
    $db->prepare('UPDATE hr_board_recipients SET attempts=?,completed_at=? WHERE notice_id=? AND employee_id=?')
        ->execute([json_encode($history),$run['at'],$id,$employee]);
}
$sample=['kind'=>'Quiz','title'=>'Fixture timed quiz','body'=>'Sample message','who'=>'all','seconds'=>120,'limit'=>1,
    'adminNote'=>'Private scope','pass'=>100,'questions'=>array_fill(0,10,['title'=>'Hidden until started','options'=>['Blue','Red'],'correct'=>1,'note'=>'Private']),
    'reflections'=>array_fill(0,2,['title'=>'Optional input','options'=>['One','Two','Three','Four']])];
$admin->change(['action'=>'draft']+$sample);
$draft=$admin->view()['drafts'][0];
checkBoard(empty($a->view()['items'])&&!isset($a->view()['drafts']));
$admin->change(['action'=>'draft']+$draft);
deniedBoard(fn()=>$admin->change(['action'=>'draft']+$draft));
checkBoard(count($admin->view()['drafts'])===1);
$draft=$admin->view()['drafts'][0];
$schedule=['action'=>'release_draft','release'=>'2099-12-16T08:15','expectedAudience'=>[22,33]]+$draft;
deniedBoard(fn()=>$admin->change(['expectedAudience'=>[22]]+$schedule));
$admin->change($schedule);
deniedBoard(fn()=>$admin->change($schedule));
$id=$admin->view()['items'][0]['id'];
checkBoard($admin->view()['drafts']===[]&&itemFor($a,$id)['scheduled']);
$start=['action'=>'start','id'=>$id,'version'=>0];
deniedBoard(fn()=>$a->change($start));
$admin->change(['action'=>'publish','id'=>$id]);
foreach([$a->view(),$a->view(true),$b->view()] as $view) {
    foreach(['Hidden until started','"correct"','Private','"standings"','Optional input','"running"'] as $needle)
        checkBoard(strpos(json_encode($view),$needle)===false);
}
deniedBoard(fn()=>$a->change(['action'=>'respond','picks'=>array_fill(0,10,1)]+$start));
deniedBoard(fn()=>$b->change(['action'=>'reflect','choices'=>[1,1]]+$start));
$a->change($start);
usleep(30000);
$b->change($start);
$reveal=['action'=>'reveal','id'=>$id,'winnerId'=>22,'confirmed'=>true];
deniedBoard(fn()=>$admin->change($reveal));
checkBoard(!isset(itemFor($admin,$id)['review']));
$one=itemFor($a,$id);
$two=itemFor($b,$id);
deniedBoard(fn()=>$admin->reviewFeedback($id,22));
checkBoard($one['running']['startedMs']<$two['running']['startedMs']);
foreach([$one,$two] as $o) {
    checkBoard($o['running']['deadlineMs']-$o['running']['startedMs']===120000);
    checkBoard(count($o['questions'])===10&&!isset($o['standings'],$o['reflections']));
    checkBoard(!preg_match('/"correct"|Private|"right"|Optional input/',json_encode($o)));
}
deniedBoard(fn()=>$a->change($start));
foreach ([$a,$b] as $who) {
    for($i=0;$i<10;$i++){
        $change=['action'=>'answer','revision'=>$i,'question'=>$i,'choice'=>($who===$b&&$i===9?0:1)]+$start;
        $who->change($change);
        deniedBoard(fn()=>$who->change($change));
    }
    $again=itemFor($who,$id);
    checkBoard($again['running']['picks'][0]===1 && $again['running']['deadlineMs']===($who===$a?$one:$two)['running']['deadlineMs']);
    $finish=['action'=>'finish','revision'=>10,'score'=>100,'elapsedMs'=>0]+$start;
    $who->change($finish);
    deniedBoard(fn()=>$who->change($finish));
    deniedBoard(fn()=>$who->change($start));
}
checkBoard(itemFor($b,$id)['tries'][0]['right']===9);
$staffResult=itemFor($b,$id);
checkBoard(!isset($staffResult['tries'][0]['picks']) && !isset($staffResult['questions']) && !isset($staffResult['people']));
$submitted=array_column(itemFor($admin,$id)['people'],null,'employeeId');
checkBoard($submitted[33]['tries'][0]['picks']===array_merge(array_fill(0,9,1),[0]));
checkBoard($submitted[22]['tries'][0]['picks']===array_fill(0,10,1));
fixtureTime($db,$id,22,70000);fixtureTime($db,$id,33,30000);
checkBoard(itemFor($admin,$id)['standings']['leaders']===['Test A']);
$old=itemFor($a,$id);
$beforeFeedback=itemFor($admin,$id);
checkBoard($admin->reviewFeedback($id,22)===null);
$a->change(['action'=>'reflect','choices'=>[null,2]]+$start);
$b->change(['action'=>'reflect','choices'=>[null,null]]+$start);
checkBoard($admin->reviewFeedback($id,22)===[null,2]);
checkBoard($admin->reviewFeedback($id,33)===[null,null]);
deniedBoard(fn()=>$a->reviewFeedback($id,22));
deniedBoard(fn()=>$b->reviewFeedback($id,22));
deniedBoard(fn()=>$admin->reviewFeedback($id,44));
checkBoard(itemFor($a,$id)['tries']===$old['tries']&&!isset(itemFor($a,$id)['reflections']));
checkBoard(itemFor($admin,$id)['standings']['leaders']===['Test A']);
checkBoard(!isset(itemFor($b,$id)['standings']));
$review=itemFor($admin,$id);
checkBoard($review['adminNote']==='Private scope' && $review['feedback'][1][2]===1);
checkBoard($review['review']===$beforeFeedback['review'] && $review['standings']===$beforeFeedback['standings']);
checkBoard(!array_column($review['people'],'responses') && !isset(itemFor($a,$id)['feedback']));
// Even after everyone finishes, the key and winner stay private.
checkBoard(!isset(itemFor($a,$id)['publishedResult']) && !$a->view(true)['items']);
$reveal['review']=$review['review'];
deniedBoard(fn()=>$a->change($reveal));
deniedBoard(fn()=>$admin->change(['confirmed'=>false]+$reveal));
deniedBoard(fn()=>$admin->change(['review'=>'stale']+$reveal));
deniedBoard(fn()=>$admin->change(['winnerId'=>33]+$reveal));
$admin->change($reveal);
deniedBoard(fn()=>$admin->change($reveal));
$ann=itemFor($admin,$id)['announcementId'];
checkBoard(count(itemFor($admin,$ann)['people'])===2);
checkBoard(!isset(itemFor($admin,$id)['review']));
foreach ([$a,$b] as $person) {
    $notice=itemFor($person,$ann);
    $released=$notice['quizResult'];
    checkBoard($notice['kind']==='Announcement' && $released['winner']==='Test A');
    checkBoard($released['answers']===array_fill(0,10,['question'=>'Hidden until started','answer'=>'Red']));
    checkBoard(itemFor($person,$id)['publishedResult']===$released);
    checkBoard(!preg_match('/"correct"|Private|Optional input|elapsedMs|standings|Test B/',json_encode($notice)));
    checkBoard($person->view(true)['items'][0]['id']===$ann);
}
checkBoard(itemFor($a,$id)['tries']===$old['tries']);
$a->change(['action'=>'respond','id'=>$ann,'version'=>0,'picks'=>[]]);
checkBoard(itemFor($a,$ann)['done']!==null);
$admin->change(['action'=>'withdraw','id'=>$ann]);
checkBoard(!isset(itemFor($a,$id)['publishedResult']));
deniedBoard(fn()=>$admin->change($reveal));
$admin->change(['action'=>'create','title'=>'Perfect score']+$sample);
$id=$admin->view()['items'][0]['id'];
foreach ([$a,$b] as $who) {
    $start=['action'=>'start','id'=>$id,'version'=>0];$who->change($start);
    for($i=0;$i<10;$i++)$who->change(['action'=>'answer','revision'=>$i,'question'=>$i,'choice'=>1]+$start);
    $who->change(['action'=>'finish','revision'=>10]+$start);
}
fixtureTime($db,$id,22,70000);fixtureTime($db,$id,33,50000);
checkBoard(itemFor($admin,$id)['standings']['leaders']===['Test B']);
fixtureTime($db,$id,22,50000);
$rank=itemFor($admin,$id)['standings'];
checkBoard($rank['exactTie']&&count($rank['leaders'])===2);
$tie=['action'=>'reveal','id'=>$id,'confirmed'=>true,'review'=>itemFor($admin,$id)['review']];
deniedBoard(fn()=>$admin->change($tie));
deniedBoard(fn()=>$admin->change(['winnerId'=>44]+$tie));
$admin->change(['winnerId'=>33]+$tie);
checkBoard(itemFor($a,$id)['publishedResult']['winner']==='Test B');
$admin->change(['action'=>'create','title'=>'Expiry']+$sample);
$id=$admin->view()['items'][0]['id'];
$start=['action'=>'start','id'=>$id,'version'=>0];
$a->change($start);
$a->change(['action'=>'answer','revision'=>0,'question'=>0,'choice'=>1]+$start);
fixtureTime($db,$id,22,121000,false);
deniedBoard(fn()=>$a->change(['action'=>'answer','revision'=>1,'question'=>1,'choice'=>1]+$start));
deniedBoard(fn()=>$a->change(['action'=>'finish','revision'=>1]+$start));
deniedBoard(fn()=>$a->change($start));
$expired=itemFor($a,$id);
$run=$expired['tries'][0];
checkBoard(!isset($run['picks']));
$autoPicks=array_column(itemFor($admin,$id)['people'],null,'employeeId')[22]['tries'][0]['picks'];
checkBoard($autoPicks===array_merge([1],array_fill(0,9,null)));
checkBoard($run['auto']&&$run['right']===1&&$run['elapsedMs']===120000&&$run['submittedMs']===$run['deadlineMs']);
checkBoard(count($expired['tries'])===1&&$expired['done']&&$expired===itemFor($a,$id)&&count($expired['reflections'])===2);
$a->change(['action'=>'reflect','choices'=>[0,3]]+$start);
checkBoard($admin->reviewFeedback($id,22)===[0,3] && itemFor($a,$id)['tries']===$expired['tries']);
echo "Verified private HR feedback review, skipped and pending choices, and unchanged results.\n";
deniedBoard(fn()=>$admin->change(['id'=>$id]+$reveal));
checkBoard(!isset(itemFor($admin,$id)['review']));
$admin->change(['action'=>'create','title'=>'Restricted quiz','who'=>'employee:22']+$sample);
$restricted=$admin->view()['items'][0]['id'];
$a->change(['action'=>'start','id'=>$restricted,'version'=>0]);
fixtureTime($db,$restricted,22,121000,false);
$admin->change(['id'=>$restricted,'review'=>itemFor($admin,$restricted)['review']]+$reveal);
$privateId=itemFor($admin,$restricted)['announcementId'];
checkBoard(!in_array($privateId,array_column($b->view()['items'],'id'),true));
checkBoard(count(itemFor($admin,$privateId)['people'])===1);
echo "Verified manual HR approval, exact ties, eligibility, withdrawal, privacy and duplicate prevention.\n";
echo "Verified server deadlines, saves, expiry, privacy, ranking, exact ties, draft locks and optional feedback.\n";

$admin->change(['action'=>'create','title'=>'Activity fixture','who'=>'employee:22']+$sample);
$invite=itemFor($admin,$admin->view()['items'][0]['id']);
$quizId=$invite['id'];
$pending=fn()=>in_array($quizId,array_column($a->view(true)['items'],'id'),true);
$person=fn()=>itemFor($admin,$quizId)['people'][0];
$request=['id'=>$quizId,'reservation'=>bin2hex(random_bytes(16))];
checkBoard($pending()&&!$person()['shownAt']&&!$person()['openedAt']);
deniedBoard(fn()=>$b->change(['action'=>'opened']+$request));
deniedBoard(fn()=>$a->change(['action'=>'shownPopup']+$request));
$a->change(['action'=>'reservePopup']+$request);
checkBoard(!$pending()&&!$person()['shownAt']);
deniedBoard(fn()=>$a->change(['action'=>'reservePopup','reservation'=>bin2hex(random_bytes(16))]+$request));
deniedBoard(fn()=>$a->change(['action'=>'shownPopup','reservation'=>bin2hex(random_bytes(16))]+$request));
$a->change(['action'=>'shownPopup']+$request);
checkBoard(!$pending()&&$person()['shownAt']&&!$person()['openedAt']);
$a->change(['action'=>'opened']+$request);
$state=itemFor($a,$quizId);
checkBoard($person()['openedAt']&&!$state['tries']&&empty($state['running'])&&!isset($state['shownAt'])&&!isset($state['questions']));
$a->change(['action'=>'start','id'=>$quizId,'version'=>0]);
$start=$person()['running']['startedMs'];
deniedBoard(fn()=>$a->change(['action'=>'opened']+$request));
deniedBoard(fn()=>$a->change(['action'=>'reservePopup']+$request));
checkBoard(!$pending()&&$person()['running']['startedMs']===$start);
echo "Verified quiz invitations, one visible pop-up, open tracking, privacy and running attempt protection.\n";

// A new round starts from zero. Only HR can see the former results.
$a->change(['action'=>'answer','id'=>$quizId,'version'=>0,'revision'=>0,'question'=>0,'choice'=>1]);
$a->change(['action'=>'finish','id'=>$quizId,'version'=>0,'revision'=>1]);
$admin->change(['action'=>'withdraw','id'=>$quizId]);
deniedBoard(fn()=>$admin->reviewFeedback($quizId,22));
$admin->change(['action'=>'create','title'=>'Another round','who'=>'employee:22','seconds'=>360]+$sample);
$round=$admin->view()['items'][0]['id'];
$db->prepare("UPDATE hr_board_notices SET content=JSON_SET(content,'$.previousId',CAST(? AS UNSIGNED)) WHERE id=?")
    ->execute([$quizId,$round]);
$report=itemFor($admin,$round);
$invite=itemFor($a,$round);
checkBoard($report['previousResults'][22]['right']===1 && !$report['standings']['leaders'] && !$report['standings']['complete']);
checkBoard(!isset($invite['previousResults']) && !isset($invite['questions']) && !$invite['tries'] && !$invite['done']);
checkBoard(!in_array($quizId,array_column($a->view()['items'],'id'),true));
$a->change(['action'=>'start','id'=>$round,'version'=>0]);
$running=itemFor($a,$round)['running'];
checkBoard($running['deadlineMs']-$running['startedMs']===360000);
echo "Verified six-minute reset, archived results, private first round and fresh standings.\n";
