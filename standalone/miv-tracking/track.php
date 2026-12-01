<?php
declare(strict_types=1);
require_once __DIR__.'/bootstrap.php';require_once __DIR__.'/tracking-store.php';header('Referrer-Policy: no-referrer');$error='';
if($_SERVER['REQUEST_METHOD']==='POST'){
 if(!valid_csrf()){http_response_code(403);$error='Refresh the page and try again.';}
 elseif(($_POST['action']??'')==='clear'){unset($_SESSION['miv_tracking_grant']);header('Location: /track.php',true,303);exit;}
 else{$number=strtoupper(trim(is_string($_POST['number']??null)?$_POST['number']:''));$secret=strtolower(trim(is_string($_POST['code']??null)?$_POST['code']:''));$g=installed()?mt_lookup($number,$secret):null;
 if($g){$_SESSION['miv_tracking_grant']=['id'=>$g[0]['id'],'hash'=>hash('sha256',$g[1]['secret']),'expires'=>time()+1800];header('Location: /track.php',true,303);exit;}
 unset($_SESSION['miv_tracking_grant']);http_response_code(404);$error='Tracking details could not be verified. Check your invoice and private code or request a new link from MIV Shipping.';}
}
$g=installed()?mt_grant():null;
if(isset($_GET['photo'])){if(!$g){http_response_code(404);exit;}mt_photo((int)$_GET['photo'],$g[0]['id']);}
mt_head('Track your shipment');?>
<header class="miv-hero"><div><p>MIV SHIPPING</p><h1>Track your shipment</h1><span>China → South Africa → Namibia</span></div><div class="miv-hero-rate"><small>Customer portal</small><strong>Tracking</strong></div></header>
<?php if($error):?><p class="mt-alert mt-error" role="alert"><?=h($error)?></p><?php endif?>
<?php if(!$g):?><section class="miv-card"><h2>Find your shipment</h2><p>Enter your invoice number and the private code supplied by MIV Shipping.</p><form method="post"><input type="hidden" name="csrf" value="<?=h(csrf())?>"><label>Invoice number<input id="mtNumber" name="number" required maxlength="30" placeholder="MIV-INV-2026-000001"></label><label>Private tracking code<input id="mtCode" name="code" required maxlength="64" autocomplete="off" spellcheck="false"></label><button class="miv-btn miv-btn-primary mt-full">Track shipment</button></form><p>For your privacy, the invoice number alone cannot open your shipment.</p></section>
<?php else:[$i,$t]=$g;$paid=mt_paid($i,$t);?><section class="miv-card"><small>SHIPMENT REFERENCE</small><h2><?=h($i['number'])?></h2><p><?=$paid?'Payment confirmed · '.h(mt_display($t['paid_on'])):($t['paid_on']?'Payment under review':'Awaiting payment confirmation')?></p><div class="mt-route"><span>China</span><i></i><span>South Africa</span><i></i><span>Namibia</span></div><p>Updates are provided by MIV Shipping. Estimated dates may change.</p></section>
<?php foreach(mt_parcels($i['id']) as $p):$pos=array_search($p['stage'],array_keys(mt_stages()),true);?><section class="miv-card"><small><?=h($p['label'])?></small><h2><?=h(mt_label($p['stage']))?></h2><p>Last updated <?=h(mt_updated($p['updated']))?> (Namibia time)</p>
<?php if($p['delay']):?><p class="mt-alert mt-error"><strong>Shipment delayed</strong><br><?=nl2br(h($p['delay']))?></p><?php endif?>
<?php foreach(['ship_on'=>['Expected shipping',5],'eta_sa'=>['Estimated arrival in South Africa',6],'eta_na'=>['Estimated arrival in Namibia',13]] as $k=>[$label,$until]):if($pos<$until):?><div class="mt-eta"><small><?=h($label)?></small><strong><?=h(mt_display($p[$k]))?></strong></div><?php endif;endforeach?>
<?php if($p['stage']==='ready'):?><p class="mt-alert"><strong>Your shipment has arrived.</strong><br>Please contact MIV Shipping through your usual contact channel to arrange collection.</p><?php endif?>
<h3>Shipment history</h3><ol class="mt-timeline"><?php mt_history($p,'/track.php?photo=');if($paid):?><li><strong>Payment received</strong><small><?=h(mt_display($t['paid_on']))?></small></li><?php endif?></ol></section><?php endforeach?>
<form method="post"><input type="hidden" name="csrf" value="<?=h(csrf())?>"><input type="hidden" name="action" value="clear"><button class="miv-btn miv-btn-secondary">Track another invoice</button></form><?php endif?><footer class="mt-footer">MIV Shipping · Customer shipment tracking</footer><?php mt_foot();?>
