<?php
declare(strict_types=1);
// Only a fresh, isolated local MySQL database named hr_board_test is used.
require_once __DIR__.'/../apps/hr-portal/includes/notice-board.php';
if (PHP_SAPI!=='cli') exit;
function checkBoard(bool $ok): void { if (!$ok) throw new RuntimeException('Board assertion failed'); }
function deniedBoard(callable $call): void {
    try { $call(); } catch (DomainException $e) {return;}
    throw new RuntimeException('Expected denied action');
}
$db=new PDO('mysql:host=localhost;dbname=hr_board_test;charset=utf8mb4','root',getenv('TEST_MYSQL_PASSWORD')?:'',
    [PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_EMULATE_PREPARES=>false]);
$db->exec("CREATE TABLE employees(id INT PRIMARY KEY,first_name VARCHAR(40),last_name VARCHAR(40),emp_number VARCHAR(40),department VARCHAR(40),status VARCHAR(20))");
$db->exec("CREATE TABLE users(id INT PRIMARY KEY,employee_id INT,role VARCHAR(20),active INT)");
$db->exec("INSERT INTO users VALUES (1,NULL,'admin',1),(2,22,'employee',1),(3,33,'employee',1),(4,44,'employee',0)");
$db->exec("INSERT INTO employees VALUES (22,'Test','A','A','Front','active'),(33,'Test','B','B','Packing','active'),(44,'Test','C','C','Front','active')");
$admin=new HrNoticeBoard($db,['id'=>1,'role'=>'admin']);
$a=new HrNoticeBoard($db,['id'=>2,'role'=>'employee','emp_id'=>22]);
$b=new HrNoticeBoard($db,['id'=>3,'role'=>'employee','emp_id'=>33]);
deniedBoard(fn()=>new HrNoticeBoard($db,['id'=>4,'role'=>'employee','emp_id'=>44]));
deniedBoard(fn()=>new HrNoticeBoard($db,['id'=>2,'role'=>'admin']));
deniedBoard(fn()=>new HrNoticeBoard($db,['id'=>2,'role'=>'employee','emp_id'=>33]));
checkBoard(!$a->view()['items']);
$admin->initialize();
$admin->initialize();
checkBoard(count($admin->view()['staff'])===2);
$create=['action'=>'create','kind'=>'Quiz','title'=>'Review','body'=>'Hidden until published','pass'=>80,'limit'=>2,
    'who'=>'department:Front','release'=>'2099-01-01T10:30','questions'=>[['title'=>'Select B','options'=>['A','B'],'correct'=>1]]];
deniedBoard(fn()=>$a->change($create));
$admin->change($create);
$first=$a->view()['items'][0];
checkBoard($first['scheduled']&&!isset($first['body'])&&!isset($first['questions'])&&!$a->view(true)['items']&&!$b->view()['items']);
$id=$first['id'];
$answer=['action'=>'respond','id'=>$id,'version'=>0,'picks'=>[0]];
deniedBoard(fn()=>$a->change($answer));
$admin->change(['action'=>'publish','id'=>$id]);
checkBoard(!isset($a->view()['items'][0]['questions'][0]['correct'])&&!isset($a->view(true)['items'][0]['questions']));
deniedBoard(fn()=>$b->change($answer));
$a->change($answer);
deniedBoard(fn()=>$a->change($answer));
checkBoard(!$a->view()['items'][0]['done']);
$a->change(['action'=>'respond','id'=>$id,'version'=>1,'picks'=>[1]]);
$finished=$admin->view()['items'][0]['people'][0];
checkBoard((bool)$finished['done']&&$finished['tries'][1]['score']===100&&!$a->view(true)['items']);
$admin->change(['action'=>'withdraw','id'=>$id]);
checkBoard(!$a->view()['items']);
foreach (['Task','Announcement','Choice'] as $kind) {
    $admin->change(['action'=>'create','kind'=>$kind,'title'=>'Example','body'=>'Review','who'=>'employee:33','options'=>['A','B']]);
    $id=$b->view(true)['items'][0]['id'];
    $b->change(['action'=>'respond','id'=>$id,'version'=>0,'picks'=>$kind==='Choice'?[1]:[]]);
    checkBoard(!$b->view(true)['items']&&!$a->view()['items']);
}
echo "Verified HR permissions, publication, targeting, attempts, privacy and responses.\n";
require __DIR__.'/hr-timed-quiz.php';
