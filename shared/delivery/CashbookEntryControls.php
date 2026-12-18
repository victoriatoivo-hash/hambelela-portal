<?php
// Included by the authenticated cashbook page. No standalone endpoint.
if(!isset($canCorrect,$fields,$h) || !$canCorrect)return;
$entryControls=static function(array $entry)use($h,$money,$fields,$today,$from,$to){
    $date=(new DateTimeImmutable($entry['effective_at'],new DateTimeZone('UTC')))->setTimezone(new DateTimeZone('Africa/Windhoek'))->format('Y-m-d\TH:i:s');
    $identity=static function()use($entry,$h,$fields){
        $fields('correct_entry');
        foreach(['entry_kind','entry_id','version'] as $key)echo '<input type="hidden" name="'.$key.'" value="'.$h($entry[$key]).'">';
    };
    if(!$entry['trashed']):?>
    <details><summary>Edit</summary><form method="post" class="cashbook-tools"><?php $identity();?><input type="hidden" name="operation" value="edit">
    <label class="bk-field">Amount (N$)<input name="amount" type="number" min="<?=$entry['entry_kind']==='expense'?'0.01':'0'?>" step="0.01" required value="<?=number_format($entry['amount_cents']/100,2,'.','')?>"></label>
    <label class="bk-field">Date and time (Namibia)<input name="effective_time" type="datetime-local" step="1" min="2026-12-01T00:00" max="<?=$today->format('Y-m-d\TH:i:s')?>" value="<?=$h($date)?>" required></label>
    <?php if($entry['entry_kind']==='expense'):?><label class="bk-field">Category<select name="category"><?php foreach(['Fuel','Airtime / Data','Bike Maintenance','Repair','Parking','Other'] as $category):?><option<?=$entry['category']===$category?' selected':''?>><?=$h($category)?></option><?php endforeach;?></select></label><?php endif;?>
    <label class="bk-field">Notes<textarea name="note" maxlength="2000"><?=$h($entry['note'])?></textarea></label>
    <label class="bk-field">Reason for editing<input name="reason" maxlength="500" required></label><button class="bk-side-button">Save changes</button></form></details>
    <?php endif;?>
    <details><summary><?=$entry['trashed']?'Restore':'Move to Trash'?></summary><form method="post" class="cashbook-tools"><?php $identity();?><input type="hidden" name="operation" value="<?=$entry['trashed']?'restore':'trash'?>">
    <p><?=$entry['trashed']?'Restore this entry and include it in balances again.':'Remove this entry from balances. You can restore it from Trash.'?></p>
    <label class="bk-field">Reason<input name="reason" maxlength="500" required></label><button class="bk-side-button"><?=$entry['trashed']?'Restore entry':'Move to Trash'?></button></form></details>
    <a href="?<?=$h(http_build_query(['from'=>$from,'to'=>$to,'tab'=>$entry['trashed']?'trash':'entries','audit_kind'=>$entry['entry_kind'],'audit_id'=>$entry['entry_id']]))?>#entry-audit">History</a>
    <?php
};
