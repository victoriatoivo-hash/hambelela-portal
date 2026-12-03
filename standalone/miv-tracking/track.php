<?php
declare(strict_types=1);
require_once __DIR__.'/bootstrap.php';require_once __DIR__.'/tracking-store.php';header('Referrer-Policy: no-referrer');$error='';
if($_SERVER['REQUEST_METHOD']==='POST'){
 if(!valid_csrf()){http_response_code(403);$error='Refresh the page and try again.';}
 elseif(($_POST['action']??'')==='clear'){unset($_SESSION['miv_tracking_grant']);header('Location: /tracking',true,303);exit;}
 else{$number=strtoupper(trim(is_string($_POST['number']??null)?$_POST['number']:''));$secret=strtolower(trim(is_string($_POST['code']??null)?$_POST['code']:''));
 unset($_SESSION['miv_tracking_grant']);
 if(installed()&&!mt_lookup_allowed()){http_response_code(429);$error='Too many tracking requests. Please try again in a few minutes.';}
 else{
 $g=installed()?($secret!==''?mt_lookup($number,$secret):mt_public_lookup($number)):null;
 if($g){$_SESSION['miv_tracking_grant']=$secret!==''?['id'=>$g[0]['id'],'hash'=>hash('sha256',$g[1]['secret']),'expires'=>time()+1800]:['id'=>$g[0]['id'],'public'=>true,'expires'=>time()+1800];header('Location: /tracking',true,303);exit;}
 http_response_code(404);$error='No tracking information is available for this invoice number yet. Check the number or contact MIV Shipping.';}
 }
}
$g=installed()?mt_grant():null;
if(isset($_GET['photo'])){if(!$g||empty($g[2])){http_response_code(404);exit;}mt_photo((int)$_GET['photo'],$g[0]['id']);}
if(isset($_GET['warehouse_photo'])){if(!$g){http_response_code(404);exit;}mt_warehouse_image((int)$_GET['warehouse_photo'],$g[0],$g[1],false,($_GET['download']??'')==='1');}
mt_head('Track your shipment');?>
<header class="miv-hero"><div><p>MIV SHIPPING</p><h1>Parcel tracking</h1><span>China → South Africa → Namibia</span></div><div class="miv-hero-rate"><small>Customer portal</small><strong>Tracking</strong></div></header>
<?php if($error):?><p class="mt-alert mt-error" role="alert"><?=h($error)?></p><?php endif?>
<section class="miv-card" id="mtLookup" <?= $g?'hidden':'' ?>><h2>Track your shipment</h2><p>Enter the invoice number issued by MIV Shipping.</p><form method="post" action="/tracking" id="mtLookupForm"><input type="hidden" name="csrf" value="<?=h(csrf())?>"><label>Invoice number<input id="mtNumber" name="number" required maxlength="30" autocomplete="off" autocapitalize="characters" placeholder="MIV-INV-2026-000001"></label><button class="miv-btn miv-btn-primary mt-full">Track shipment</button></form><p>Find the invoice number at the top of your MIV Shipping invoice.</p></section>
<?php if($g):[$i,$t,$private]=$g;?>
<section class="miv-card mt-customer-reference"><small>SHIPMENT REFERENCE</small><h2><?=h($i['number'])?></h2></section>
<?php mt_customer_timeline($i,$t,$private); ?>
<form method="post" action="/tracking"><input type="hidden" name="csrf" value="<?=h(csrf())?>"><input type="hidden" name="action" value="clear"><button class="miv-btn miv-btn-secondary">Track another invoice</button></form><?php endif?><footer class="mt-footer">MIV Shipping · Customer shipment tracking</footer><?php mt_foot();?>
