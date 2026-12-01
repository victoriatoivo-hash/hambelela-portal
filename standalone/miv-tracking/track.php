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
mt_head('Track your shipment');?>
<header class="miv-hero"><div><p>MIV SHIPPING</p><h1>Parcel tracking</h1><span>China → South Africa → Namibia</span></div><div class="miv-hero-rate"><small>Customer portal</small><strong>Tracking</strong></div></header>
<?php if($error):?><p class="mt-alert mt-error" role="alert"><?=h($error)?></p><?php endif?>
<section class="miv-card" id="mtLookup" <?= $g?'hidden':'' ?>><h2>Track your shipment</h2><p>Enter the invoice number issued by MIV Shipping.</p><form method="post" action="/tracking" id="mtLookupForm"><input type="hidden" name="csrf" value="<?=h(csrf())?>"><label>Invoice number<input id="mtNumber" name="number" required maxlength="30" autocomplete="off" autocapitalize="characters" placeholder="MIV-INV-2026-000001"></label><button class="miv-btn miv-btn-primary mt-full">Track shipment</button></form><p>Find the invoice number at the top of your MIV Shipping invoice.</p></section>
<?php if($g):[$i,$t,$private]=$g;$paid=mt_paid($i,$t);?><section class="miv-card"><small>SHIPMENT REFERENCE</small><h2><?=h($i['number'])?></h2><p><?=$paid?'Payment confirmed · '.h(mt_display($t['paid_on'])):($t['paid_on']?'Payment under review':'Awaiting payment confirmation')?></p><div class="mt-route"><span>China</span><i></i><span>South Africa</span><i></i><span>Namibia</span></div><p>Updates are provided by MIV Shipping. Estimated dates may change.</p></section>
<?php mt_render_receiving($i,$t,false,$private); ?>
<?php foreach(mt_parcels($i['id']) as $p):$pos=array_search($p['stage'],array_keys(mt_stages()),true);?><section class="miv-card"><small><?=h($private?$p['label']:'Parcel '.(array_search($p['id'],array_column(mt_parcels($i['id']),'id'),true)+1))?></small><h2><?=h(mt_label($p['stage']))?></h2><p>Last updated <?=h(mt_updated($p['updated']))?> (Namibia time)</p>
<?php if($p['delay']):?><p class="mt-alert mt-error"><strong>Shipment delayed</strong><?php if($private):?><br><?=nl2br(h($p['delay']))?><?php else:?><br>MIV Shipping will update the expected dates when confirmed.<?php endif?></p><?php endif?>
<?php mt_render_allocations($i,$p,false,$paid); ?>
<?php foreach(['ship_on'=>['Expected shipping',5],'eta_sa'=>['Estimated arrival in South Africa',6],'eta_na'=>['Estimated arrival in Namibia',13]] as $k=>[$label,$until]):if($pos<$until):?><div class="mt-eta"><small><?=h($label)?></small><strong><?=h(mt_display($p[$k]))?></strong></div><?php endif;endforeach?>
<?php if($p['stage']==='ready'):?><p class="mt-alert"><strong>Your shipment has arrived.</strong><br>Please contact MIV Shipping through your usual contact channel to arrange collection.</p><?php endif?>
<h3>Shipment history</h3><ol class="mt-timeline"><?php mt_history($p,'/track.php?photo=',$private);if($paid):?><li><strong>Payment received</strong><small><?=h(mt_display($t['paid_on']))?></small></li><?php endif?></ol></section><?php endforeach?>
<form method="post" action="/tracking"><input type="hidden" name="csrf" value="<?=h(csrf())?>"><input type="hidden" name="action" value="clear"><button class="miv-btn miv-btn-secondary">Track another invoice</button></form><?php endif?><footer class="mt-footer">MIV Shipping · Customer shipment tracking</footer><?php mt_foot();?>
