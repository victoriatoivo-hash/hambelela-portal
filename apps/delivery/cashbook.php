<?php
declare(strict_types=1);
use Hambelela\Delivery\AccountingService;
use Hambelela\Delivery\Cashbook;
use Hambelela\Delivery\DeliveryPolicy;
use Hambelela\Delivery\FrontSession;

require_once dirname(__DIR__,2).'/config.php';
require_once BASE_PATH.'/shared/delivery/ReleaseFlags.php';
if(!defined('DELIVERY_ENABLED') || !DELIVERY_ENABLED){http_response_code(503);exit('Delivery is unavailable.');}
require_once BASE_PATH.'/shared/delivery/AccountingService.php';
$partner=isset($cashbookPartner);
if(!$partner){
    require_once BASE_PATH.'/apps/operations/operations.php';
    require_login();
    require_once BASE_PATH.'/shared/delivery/FrontSession.php';
    try{
        $actor=FrontSession::actor(db(),(int)current_user()['id']);
        if(!DeliveryPolicy::can($actor,'delivery_cashbook_manage'))throw new DomainException();
    }catch(DomainException $e){http_response_code(403);exit('Delivery cashbook access denied.');}
    $_SESSION['delivery_front_csrf']=$_SESSION['delivery_front_csrf']??bin2hex(random_bytes(32));
}
header('Cache-Control: private, no-store');
$reader=new Cashbook(db());
if(isset($_GET['reminder'])){
    if($partner||$_SERVER['REQUEST_METHOD']!=='GET'){http_response_code(403);exit;}
    header('Content-Type: application/json');
    echo json_encode(['pending'=>$reader->pendingCount()]);
    exit;
}

$today=(new DateTimeImmutable('now',new DateTimeZone('Africa/Windhoek')));
$from=(string)($_GET['from']??Cashbook::FIRST_DAY);
$to=(string)($_GET['to']??$today->format('Y-m-d'));
$pp=max(1,(int)($_GET['pending_page']??1));
$hp=max(1,(int)($_GET['history_page']??1));
$error='';
if($_SERVER['REQUEST_METHOD']==='POST'){
    if($partner){http_response_code(403);exit('Read-only account.');}
    try{
        FrontSession::csrf((string)($_POST['csrf']??''));
        $service=new AccountingService(db());
        $uuid=(string)($_POST['uuid']??'');
        switch($_POST['action']??''){
            case 'skip_bookkeeping':
            case 'bookkeeping_fee':$service->confirmBookkeepingFee($actor,$uuid,$_POST);break;
            case 'receive':$service->receiveFee($actor,$uuid,$_POST);break;
            case 'opening':$service->openingCash($actor,$uuid,(string)($_POST['amount']??''));break;
            case 'expense':$service->expense($actor,$uuid,[
                'effective_time'=>$_POST['effective_time']??'','date'=>!empty($_POST['effective_time'])?substr((string)$_POST['effective_time'],0,10):$today->format('Y-m-d'),'category'=>$_POST['category']??'','amount'=>$_POST['amount']??'',
                'description'=>$_POST['description']??'','paid'=>true],true);break;
            default:throw new DomainException('Unknown cashbook entry.');
        }
        $_SESSION['cashbook_saved']=true;
        header('Location: cashbook.php?'.http_build_query(['from'=>$from,'to'=>$to]),true,303);exit;
    }catch(DomainException $e){$error=$e->getMessage();}
}
$saved=!$partner&&!empty($_SESSION['cashbook_saved']);
unset($_SESSION['cashbook_saved']);
try{$sheet=$reader->sheet($from,$to,$pp,$hp);}
catch(DomainException $e){http_response_code(400);exit(htmlspecialchars($e->getMessage(),ENT_QUOTES,'UTF-8'));}
$h=static function($value){return htmlspecialchars((string)$value,ENT_QUOTES,'UTF-8');};
$money=static function($cents){return 'N$ '.number_format((int)$cents/100,2);};
$time=static function($stamp){return (new DateTimeImmutable($stamp,new DateTimeZone('UTC')))->setTimezone(new DateTimeZone('Africa/Windhoek'))->format('d M Y H:i:s');};
$fields=static function(string $action)use($h){
    $bytes=random_bytes(16);$bytes[6]=chr((ord($bytes[6])&15)|64);$bytes[8]=chr((ord($bytes[8])&63)|128);
    $uuid=vsprintf('%s%s-%s-%s-%s-%s%s%s',str_split(bin2hex($bytes),4));
    echo '<input type="hidden" name="csrf" value="'.$h($_SESSION['delivery_front_csrf']).'"><input type="hidden" name="uuid" value="'.$uuid.'"><input type="hidden" name="action" value="'.$h($action).'">';
};
$pageLink=static function($pending,$history)use($from,$to,$h){return '?'.$h(http_build_query(['from'=>$from,'to'=>$to,'pending_page'=>$pending,'history_page'=>$history]));};
if($partner){require_once BASE_PATH.'/shared/delivery/PartnerShell.php';\Hambelela\Delivery\PartnerShell::begin($cashbookPartner,true);}
else{require_once BASE_PATH.'/shared/delivery/PortalShell.php';\Hambelela\Delivery\PortalShell::begin(false,false,true);}
$sources=$partner?[]:$reader->historicalSources();
$b=$sheet['balance'];
$icon=static function(string $name):string {
    $paths=[
        'book'=>'<path d="M4 4h14a2 2 0 0 1 2 2v14H6a2 2 0 0 1-2-2zm4 0v16m7-12h5m-5 4h5"/>',
        'down'=>'<circle cx="12" cy="12" r="9"/><path d="M12 7v10m-4-4 4 4 4-4"/>',
        'up'=>'<circle cx="12" cy="12" r="9"/><path d="M12 17V7m-4 4 4-4 4 4"/>',
        'scale'=>'<path d="M12 3v17m-5 1h10M3 7l18-3M5 7l-3 7h6zm13-2-3 7h6z"/>',
        'wallet'=>'<path d="M4 7V5l13-3v5M3 7h18v13H3zM21 12h-6v4h6"/>'
    ];
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'.$paths[$name].'</svg>';
};
?>
<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Delivery cashbook · Hambelela</title></head>
<body data-delivery-cashbook<?=$partner?' class="ess-dashboard cashbook-partner"':''?>><main class="delivery-main"><div class="ess-bookkeeping-page delivery-cashbook">
<header class="ledger-top"><div class="book-heading-group"><div class="book-title-row"><span class="book-page-icon"><?=$icon('book')?></span><h1>Delivery cashbook</h1></div><p class="ledger-subtitle">Delivery fees received, driver expenses and cash on hand.</p></div><a class="cashbook-link" href="<?=$partner?'workspace.php':'../operations/bookkeeping.php'?>"><?=$partner?'Delivery workspace':'Back to Bookkeeping'?></a></header>
<?php if($saved):?><p role="status">Cashbook entry recorded.</p><?php endif;?>
<?php if($error!==''):?><p role="alert" class="form-error"><?=$h($error)?></p><?php endif;?>
<div data-cashbook-sheet data-revision="<?=$h(hash('sha256',serialize([$sheet,$sources])))?>">
<section class="stat-grid" aria-label="Cash statement">
<?php foreach([
    ['Cash in',$money($b['cash_in']),'down','Money received in period'],
    ['Cash out',$money($b['cash_out']),'up','Money paid in period'],
    ['Opening balance',$money($b['opening']),'scale','Brought forward'],
    ['Deliveries completed',$sheet['delivered'],'book','Delivered in period'],
    ['Closing balance',$money($b['opening']+$b['cash_in']-$b['cash_out']),'wallet','As at '.$to]
] as [$label,$value,$symbol,$detail]):?>
<article class="stat-card <?=$symbol==='wallet'?'book-current-kpi':''?>"><div class="stat-heading"><?=$icon($symbol)?><span class="stat-label"><?=$h($label)?></span></div><div class="stat-content"><strong class="stat-value"><?=$h($value)?></strong><span class="stat-help"><?=$h($detail)?></span></div></article>
<?php endforeach;?></section>
<?php if(!$partner && $sheet['book']['opening_cents']===null):?><section class="bk-opening-prompt"><form method="post" class="bk-opening-inner"><?php $fields('opening');?><div><label for="opening-cash" class="bk-opening-title">Open the delivery fund</label><div class="bk-opening-sub">Enter the cash held when the book started on <?=$h($time($sheet['book']['started_at']))?>.</div></div><div class="bk-opening-right"><div class="bk-opening-input-wrap"><span>N$</span><input id="opening-cash" type="number" min="0" step="0.01" required name="amount" placeholder="0.00"></div><button class="bk-opening-btn">Record opening float</button></div></form></section><?php endif;?>
<form class="cashbook-tools" method="get" aria-label="Statement date range"><label class="bk-field">From<input type="date" name="from" required value="<?=$h($from)?>"></label><label class="bk-field">To<input type="date" name="to" required value="<?=$h($to)?>"></label><button class="bk-side-button">Apply dates</button></form>
<section class="day-group" id="pending"><header class="cashbook-section"><h2 class="day-name">Fees pending confirmation</h2><span class="day-count">Shop and partner orders · From 1 December 2026</span></header>
<?php if(!$sheet['fees']):?><p class="cashbook-empty">No outstanding delivery fees.</p><?php else:?><div class="ledger-board"><table><thead><tr class="ledger-header"><th>Order number</th><th>Source</th><th>Delivery date</th><th>Delivery status</th><th>Delivery fee</th><th>Received</th><th>Pending</th><?php if(!$partner):?><th>Cash received</th><?php endif;?></tr></thead><tbody>
<?php foreach(array_slice($sheet['fees'],0,50) as $j): $remaining=$j['fee']-$j['received'];?><tr><td><?=$h($j['reference'])?></td><td><?=$h($j['source'])?></td><td><?=$h($j['scheduled_date'])?></td><td><?=$h(str_replace('_',' ',$j['status']))?><?=$j['fee_payer']==='already_paid'?' · paid on invoice':''?></td><td><?=$money($j['fee'])?></td><td><?=$money($j['received'])?></td><td><?=$money($remaining)?></td>
<?php if(!$partner):?><td><details><summary>Confirm receipt</summary><form method="post"><?php $fields('receive');?><input type="hidden" name="delivery_id" value="<?=(int)$j['id']?>"><input type="hidden" name="remaining" value="<?=(int)$remaining?>"><label class="bk-field">Amount actually received (N$)<input name="amount" type="number" min=".01" max="<?=number_format($remaining/100,2,'.','')?>" step=".01" required></label><label class="bk-field">Received at (Namibia time, blank for now)<input type="datetime-local" min="2026-12-01T00:00" name="effective_time"></label><label class="bk-field">Note (required for a short payment)<input name="note" maxlength="500"></label><button class="bk-side-button">Confirm money received</button></form></details></td><?php endif;?></tr><?php endforeach;?></tbody></table></div><?php endif;?>
<?php if($sources):?>
<details class="past-bookkeeping"><summary>Review past Bookkeeping receipts (<?=count($sources)?>)</summary>
<p>These cash-in entries mention delivery. Confirm only the fee paid into the driver fund. Each confirmation keeps the original Bookkeeping date.</p>
<div class="ledger-board"><table><thead><tr><th>Bookkeeping entry</th><th>Original date</th><th>Cash in</th><th>Unallocated</th><th>Delivery fee</th></tr></thead><tbody>
<?php foreach($sources as $source):?><tr><td>#<?=(int)$source['id']?> · <?=$h($source['description'])?><?php if(!empty($source['notes'])):?><small><?=$h($source['notes'])?></small><?php endif;?><small><?=$h($source['created_by_name'])?></small></td><td><?=$h($source['transaction_date'])?></td><td><?=$money($source['source_cents'])?></td><td><?=$money($source['available'])?></td><td>
<details><summary>Confirm delivery portion</summary><form method="post"><?php $fields('bookkeeping_fee');?>
<input type="hidden" name="source_id" value="<?=(int)$source['id']?>"><input type="hidden" name="available" value="<?=(int)$source['available']?>">
<label class="bk-field">Order or delivery reference<input name="order_reference" maxlength="190"></label>
<label><input type="checkbox" value="1" name="no_job"> No matching portal delivery</label>
<label class="bk-field">Delivery fee received (N$)<input required type="number" min=".01" max="<?=number_format($source['available']/100,2,'.','')?>" step=".01" name="amount"></label>
<label><input type="checkbox" name="reviewed" value="1" checked> This accounts for all delivery fees on this Bookkeeping entry</label>
<button class="bk-side-button">Confirm historical fee</button></form>
<form method="post"><?php $fields('skip_bookkeeping');?><input type="hidden" name="source_id" value="<?=(int)$source['id']?>"><input type="hidden" name="available" value="<?=(int)$source['available']?>"><button>No delivery fee in remaining amount</button></form></details></td></tr><?php endforeach;?></tbody></table></div></details>
<?php endif;?>
<?php if($pp>1):?><a href="<?=$pageLink($pp-1,$hp)?>#pending">Previous deliveries</a><?php endif;?> <?php if(count($sheet['fees'])>50):?><a href="<?=$pageLink($pp+1,$hp)?>#pending">Next deliveries</a><?php endif;?></section>
<section class="day-group" id="entries"><header class="cashbook-section"><h2 class="day-name">Cash entries</h2><span class="day-count">Namibia time</span></header>
<?php if(!$partner):?><details><summary>Record money out</summary><form method="post" class="cashbook-tools"><?php $fields('expense');?><label class="bk-field">Category<select name="category"><option value="Fuel">Petrol / fuel</option><option>Airtime / Data</option><option>Bike Maintenance</option><option>Repair</option><option>Parking</option><option>Other</option></select></label><label class="bk-field">Amount paid (N$)<input name="amount" type="number" required min=".01" step=".01"></label><label class="bk-field">Paid at (Namibia time, blank for now)<input type="datetime-local" min="2026-12-01T00:00" name="effective_time"></label><label class="bk-field">What was it for?<input name="description" required maxlength="2000"></label><button class="bk-side-button">Record money out</button></form></details><?php endif;?>
<?php if(!$sheet['history']):?><p class="cashbook-empty">No movements in this period.</p><?php else:?><div class="ledger-board"><table><thead><tr class="ledger-header"><th>Time (Namibia)</th><th>Order / category</th><th>Entry</th><th>Recorded by</th><th>Money in</th><th>Money out</th><th>Running balance</th></tr></thead><tbody>
<?php foreach(array_slice($sheet['history'],0,50) as $m):?><tr><td><?=$h($time($m['stamp']))?><?php if($m['logged_at']!==$m['stamp']):?><small>Recorded <?=$h($time($m['logged_at']))?></small><?php endif;?></td><td><?=$h($m['reference'])?></td><td><?=$h(((int)$m['kind']===1?'Delivery fee received ':'').$m['description'].((int)$m['kind']===0?' · '.$money($m['amount']):''))?></td><td><?=$h($m['full_name'])?></td><td><?=(int)$m['kind']!==0 && $m['amount']>0?$money($m['amount']):'—'?></td><td><?=$m['amount']<0?$money(-$m['amount']):'—'?></td><td><?=$money($b['opening']+$m['period_balance'])?></td></tr><?php endforeach;?></tbody></table></div><?php endif;?>
<?php if($hp>1):?><a href="<?=$pageLink($pp,$hp-1)?>#entries">Previous entries</a><?php endif;?> <?php if(count($sheet['history'])>50):?><a href="<?=$pageLink($pp,$hp+1)?>#entries">Next entries</a><?php endif;?></section>
</div></div></main><script defer src="<?=$h(BASE_URL)?>/assets/js/delivery-cashbook.js?v=<?=filemtime(BASE_PATH.'/assets/js/delivery-cashbook.js')?>"></script></body></html>
