<?php
declare(strict_types=1);
require_once __DIR__.'/bootstrap.php';require_role('owner_admin');require_once __DIR__.'/tracking-store.php';
$owner=(int)current_user()['id'];$id=(int)($_GET['id']??$_POST['invoice_id']??0);$i=$id?mt_invoice($id,$owner):null;
if($id&&!$i){http_response_code(404);exit('Invoice not found.');}
if(mt_table('miv_invoices'))mt_schema();
$t=$i?mt_tracker($id):null;if($t&&(int)$t['owner_id']!==$owner){http_response_code(404);exit;}
if(isset($_GET['photo'])){if(!$t){http_response_code(404);exit;}mt_photo((int)$_GET['photo'],$id);}
$error='';$notice=$_SESSION['mt_notice']??'';unset($_SESSION['mt_notice']);
if($_SERVER['REQUEST_METHOD']==='POST'){
 if(!$i||!valid_csrf()){http_response_code(403);$error='Session expired. Reload and try again.';}
 else try{mt_save($id,$owner,$_POST,($_POST['action']??'')==='update'?mt_images($_FILES['photos']??[]):[]);$_SESSION['mt_notice']='Shipment update saved.';header('Location: /shipments.php?id='.$id,true,303);exit;}
 catch(InvalidArgumentException $e){http_response_code(422);$error=$e->getMessage();}catch(Throwable $e){error_log('MIV shipment update failed: '.get_class($e));http_response_code(500);$error='Update failed. No partial update was committed.';}
 $i=mt_invoice($id,$owner);$t=mt_tracker($id);
}
function mt_hidden(int $id,string $a): void{echo '<input type="hidden" name="csrf" value="'.h(csrf()).'"><input type="hidden" name="invoice_id" value="'.$id.'"><input type="hidden" name="action" value="'.h($a).'">';}
mt_head('Shipments');?>
<nav class="mt-nav"><a href="/">← MIV Shipping</a><a href="/#invoices">Invoices</a><a href="/shipments.php">Shipments</a><a href="/track.php" target="_blank" rel="noopener">Customer tracking ↗</a></nav>
<header class="miv-hero"><div><p>MIV SHIPPING</p><h1>Shipment management</h1><span>China → South Africa → Namibia</span></div><div class="miv-hero-rate"><small>Invoice-linked</small><strong>Tracking</strong></div></header>
<?php if($error):?><p class="mt-alert mt-error" role="alert"><?=h($error)?></p><?php endif?><?php if($notice):?><p class="mt-alert" role="status"><?=h($notice)?></p><?php endif?>
<?php if(!$i):$rows=mt_table('miv_invoices')?mt_rows('SELECT id FROM miv_invoices WHERE owner_id=? ORDER BY id DESC',[$owner]):[];?>
<section class="miv-card"><h2>Invoices &amp; shipments</h2><p>Search by invoice number or customer.</p><input id="mtSearch" aria-label="Search invoices" placeholder="Search invoice or customer">
<?php foreach($rows as $r):$v=mt_invoice((int)$r['id'],$owner);if(!$v)continue;$tt=mt_tracker($v['id']);?>
<div class="mt-row" data-mt-row><div><strong><?=h($v['number'])?></strong><p><?=h($v['customer'])?> · <?=h(mt_display($v['issued_on']))?></p><small><?=!$tt?'Tracking not enabled':(!mt_paid($v,$tt)?'Payment confirmation required':h(implode(' · ',array_map(fn($p)=>$p['label'].': '.mt_label($p['stage']),mt_parcels($v['id'])))))?></small></div><a class="miv-btn miv-btn-primary" href="/shipments.php?id=<?=$v['id']?>">Manage shipment</a></div><?php endforeach?><?php if(!$rows):?><p>No invoices yet.</p><?php endif?></section>
<?php else:?>
<section class="miv-card"><a href="/shipments.php">← All shipments</a><h2><?=h($i['number'])?></h2><p><?=h($i['customer'])?></p>
<?php if(!$t):?><p>Enable tracking for this invoice. This will not mark the invoice paid.</p><form method="post"><?php mt_hidden($id,'enable')?><button class="miv-btn miv-btn-primary">Enable tracking</button></form>
<?php else:$link='https://chin.hambelelaorganic.com/track.php#'.$i['number'].'.'.$t['secret'];$paid=mt_paid($i,$t);?>
<label>Private tracking link<input id="mtLink" readonly value="<?=h($link)?>"></label><div class="miv-actions"><button class="miv-btn miv-btn-primary" type="button" id="mtCopy">Copy tracking link</button><a class="miv-btn miv-btn-secondary" href="<?=h($link)?>" target="_blank" rel="noopener">Open customer tracking</a></div><p id="mtCopyStatus" role="status">Share only with this customer. The link pre-fills their invoice and private code.</p><details><summary>Replace private link</summary><form method="post" data-mt-confirm="Replace this customer's link?"><?php mt_hidden($id,'rotate')?><button class="miv-btn miv-btn-secondary">Generate new link</button></form></details><?php endif?></section>
<?php if($t):?>
<section class="miv-card"><h2>Payment confirmation</h2><?php if($paid):?><p class="mt-alert">Payment confirmed on <?=h(mt_display($t['paid_on']))?>.</p><?php else:?>
<?php if($t['paid_on']):?><p class="mt-alert mt-error">Invoice total changed. Recheck payment.</p><?php endif?><p>Invoice total: <strong>N$ <?=number_format($i['total_cents']/100,2)?></strong></p><form method="post"><?php mt_hidden($id,'pay')?><input type="hidden" name="version" value="<?=(int)$t['version']?>"><input type="hidden" name="total" value="<?=(int)$i['total_cents']?>">
<?php if(mt_linked($i)):?><p>Matching full payment recorded in Orders &amp; Payments.</p><button class="miv-btn miv-btn-primary" name="basis" value="linked">Confirm recorded payment</button><?php endif?>
<div class="mt-grid"><label>Actual payment date<input type="date" name="paid_on" value="<?=date('Y-m-d')?>" max="<?=date('Y-m-d')?>"></label><label>Private payment reference<input name="payment_note" maxlength="600"></label></div><label class="mt-check"><input type="checkbox" name="verified" value="yes"> I verified the full invoice payment.</label><button class="miv-btn miv-btn-secondary" name="basis" value="manual">Confirm verified payment manually</button></form><?php endif?></section>
<?php foreach(mt_parcels($id) as $p):$keys=array_keys(mt_stages());$pos=array_search($p['stage'],$keys,true);?>
<section class="miv-card"><div class="miv-card-head"><div><h2><?=h($p['label'])?></h2><p><?=h(mt_label($p['stage']))?> · <?=h(mt_updated($p['updated']))?></p></div></div>
<div class="mt-dates"><?php foreach(['ship_on'=>'Expected shipping','eta_sa'=>'South Africa ETA','eta_na'=>'Namibia ETA'] as $k=>$label):?><div><small><?=h($label)?></small><strong><?=h(mt_display($p[$k]))?></strong></div><?php endforeach?></div>
<?php if($p['delay']):?><p class="mt-alert mt-error">Delayed: <?=h($p['delay'])?></p><?php endif?>
<?php if($paid):?><form method="post" enctype="multipart/form-data"><?php mt_hidden($id,'update')?><input type="hidden" name="parcel_id" value="<?=$p['id']?>"><input type="hidden" name="version" value="<?=$p['version']?>"><div class="mt-grid"><label>Actual update date<input name="day" type="date" value="<?=date('Y-m-d')?>" max="<?=date('Y-m-d')?>" required></label><?php foreach(['ship_on'=>'Expected shipping','eta_sa'=>'Expected arrival in SA','eta_na'=>'Expected arrival in Namibia'] as $k=>$label):?><label><?=h($label)?><input type="date" name="<?=$k?>" value="<?=h($p[$k]??'')?>"></label><?php endforeach?></div>
<label>Customer-visible update / reason for revised dates<textarea name="note" rows="3" maxlength="600"></textarea></label><label>Shipment photos (up to 4, each under 5 MB)<input type="file" name="photos[]" accept="image/jpeg,image/png,image/webp" multiple></label><h3>Update shipment stage</h3><div class="mt-grid"><?php foreach(mt_stages() as $k=>$label):$n=array_search($k,$keys,true);if($n<2)continue;?><button class="miv-btn <?=$n===$pos+1?'miv-btn-primary':'miv-btn-secondary'?>" name="stage" value="<?=h($k)?>" <?=$n<=$pos?'disabled':''?>><?=$n<=$pos?'✓ ':''?><?=h($label)?></button><?php endforeach?></div>
<div class="miv-actions"><button class="miv-btn miv-btn-secondary" name="kind" value="eta">Save ETA / update</button><button class="miv-btn miv-btn-secondary" name="kind" value="photo">Save photos</button><?php if($p['stage']!=='completed'):?><button class="miv-btn miv-btn-secondary" name="kind" value="<?=$p['delay']?'resume':'delay'?>"><?=$p['delay']?'Resolve delay':'Report delay'?></button><?php endif?></div></form><?php else:?><p>Confirm payment to enable shipment updates.</p><?php endif?>
<h3>Update history</h3><ol class="mt-timeline"><?php mt_history($p,'/shipments.php?id='.$id.'&photo=');if($t['paid_on']):?><li><strong>Payment confirmed</strong><small><?=h(mt_display($t['paid_on']))?></small></li><?php endif?></ol></section>
<?php endforeach?><section class="miv-card"><h3>Add another parcel</h3><form method="post"><?php mt_hidden($id,'parcel')?><label>Parcel name (optional)<input name="label" maxlength="100" placeholder="Parcel 2"></label><button class="miv-btn miv-btn-secondary">Add parcel</button></form></section><?php endif;endif;mt_foot();?>
