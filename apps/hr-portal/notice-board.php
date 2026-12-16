<?php
declare(strict_types=1);
require_once __DIR__.'/config.php';
require_once __DIR__.'/includes/notice-board.php';
requireLogin();
header('Cache-Control: private, no-store');
header('X-Content-Type-Options: nosniff');
$user=currentUser();
if (!$user || (int)$_SESSION['user_id']!==(int)$user['id']) {
    http_response_code(403);
    exit;
}
$api=isset($_GET['api']);
if ($api) header('Content-Type: application/json; charset=utf-8');
try {
    $service=new HrNoticeBoard(db(),$user);
    $admin=$user['role']==='admin';
    if ($api) {
        $tokenKey='hr_board_token_'.$user['id'];
        if ($_SERVER['REQUEST_METHOD']==='POST') {
            $token=$_SERVER['HTTP_X_HR_NOTICE_TOKEN']??'';
            if (!$token || !hash_equals($_SESSION[$tokenKey]??'', $token)) {
                throw new DomainException('Your session expired. Refresh and try again.');
            }
            $request=json_decode(file_get_contents('php://input'),true,16);
            if (!is_array($request)) throw new InvalidArgumentException('Invalid notice request.');
            $service->change($request);
            if (in_array($request['action']??'', ['opened','reservePopup','shownPopup'], true)) {
                echo json_encode(['ok'=>true]);exit;
            }
        } elseif ($_SERVER['REQUEST_METHOD']==='GET') {
            if (isset($_GET['feedback'])) {
                $id=filter_input(INPUT_GET,'feedback',FILTER_VALIDATE_INT);
                $employee=filter_input(INPUT_GET,'employee',FILTER_VALIDATE_INT);
                if ($id<1 || $employee<1) throw new InvalidArgumentException('Select a quiz and employee.');
                echo json_encode(['choices'=>$service->reviewFeedback($id,$employee)],JSON_THROW_ON_ERROR);
                exit;
            }
            if ($admin && !isset($_GET['progress'])) $service->initialize();
        } else {
            http_response_code(405);exit;
        }
        if (empty($_SESSION[$tokenKey])) $_SESSION[$tokenKey]=bin2hex(random_bytes(32));
        $invites=!$admin && $_SERVER['REQUEST_METHOD']==='GET' && isset($_GET['invites']);
        echo json_encode($service->view($invites)+['token'=>$_SESSION[$tokenKey]],JSON_THROW_ON_ERROR | JSON_INVALID_UTF8_SUBSTITUTE);
        exit;
    }
} catch (Throwable $e) {
    $expected=$e instanceof DomainException || $e instanceof InvalidArgumentException;
    if (!$expected) error_log('HR board unavailable: '.get_class($e).' '.$e->getCode());
    $error=$expected?$e->getMessage():'Unable to load HR notices. Please refresh the page.';
    http_response_code($expected?($e instanceof DomainException?403:422):503);
    exit($api?json_encode(['error'=>$error]):htmlspecialchars($error,ENT_QUOTES,'UTF-8'));
}
?>
<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>HR Notice Board — Hambelela HR</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Figtree:wght@400;500;600;700;800&display=swap">
<link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.0/css/all.min.css">
<link rel="stylesheet" href="includes/styles.css">
</head>
<body>
<?php include __DIR__.($admin?'/includes/sidebar.php':'/includes/emp-sidebar.php'); ?>
<div class="main">
  <div class="topbar"><div class="topbar-title">HR Notice Board</div></div>
  <div class="content">
    <?php include __DIR__.'/includes/notice-widget.php'; ?>
  </div>
</div>
</body></html>
