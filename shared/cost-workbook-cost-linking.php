<?php
declare(strict_types=1);

/** Explicit, shared parent-product identity link. Never sends a WooCommerce write. */
function rpl_parent(array $body): int {return (int)explode(':',(string)($body['website_key']??''))[0];}
/** Zero retains the existing all-sizes operation; a positive ID selects one variation. */
function rpl_variation(array $input): int {
    $value=$input['website_variation_id']??0;
    if(!preg_match('/^\d+$/',(string)$value))throw new DomainException('Choose a valid website variation.');
    return (int)$value;
}
function rpl_in_scope(int $parent,int $variation,int $candidateParent,int $candidateVariation):bool {
    return $candidateParent===$parent && (!$variation || $candidateVariation===$variation);
}
function rpl_placeholder(array $body): bool {
    return empty($body['id']) && empty($body['website_key']) && empty($body['manual_name']) && empty($body['packaging_confirmed']) && ($body['size_conversion_id']??'')==='' && ($body['selling_price_inc_vat']??'')==='' && empty($body['packaging_material_id']) && empty($body['packaging_setup_id']) && ($body['packaging_manual_cost']??'')==='';
}
/** Keep standalone sizes intact; only overlapping or unresolved sizes need reconciliation. */
function rpl_check_internal_size($sizeId,array $sites,array $sources,array $product): void {
    $sizes=rpm_sizes($sources,$product);$internal=rpm_find($sizes,'id',(int)$sizeId);
    $countBasis=in_array($product['costing_basis'],['count','ready_made'],true);
    if((string)$sizeId==='0'&&$countBasis)$internal=['id'=>0,'label'=>'1 unit','base_value'=>1];
    if(!$internal)throw new DomainException('An internal pricing row needs its size confirmed before linking. Its saved values have not been changed.');
    foreach($sites as $site){
        $websiteSize=rpm_site_size($site,$sizes);
        if($websiteSize===null&&$countBasis)$websiteSize=0;
        if($websiteSize===null)throw new DomainException('A website variation has an unresolved size. Confirm its size before linking so an internal row cannot be duplicated.');
        $matched=rpm_find($sizes,'id',$websiteSize);
        if($websiteSize===0&&$countBasis)$matched=['base_value'=>1];
        if($matched && abs((float)$matched['base_value']-(float)$internal['base_value'])<0.000000001)
            throw new DomainException('An internal pricing row already exists for website size '.$internal['label'].'. Use Link Website Variation on that existing row first. Its price and packaging will be preserved; no duplicate will be created.');
    }
}
/** Use the current approved financial values when the price has no worksheet draft. */
function rpl_saved_unit_body(PDO $pdo,array $price):array {
    $q=$pdo->prepare('SELECT selling_price_inc_vat,source_json FROM cw_retail_price_versions WHERE retail_price_id=? AND version_no=?');
    $q->execute([$price['id'],$price['current_version']]);
    $version=$q->fetch();
    if(!$version)throw new DomainException('The approved unit price is missing its current version. Review its price history before linking.');
    $source=json_decode($version['source_json'],true)?:[];
    return rps_body(array_merge($source,$price,[
        'selling_price_inc_vat'=>$version['selling_price_inc_vat'],'selling_price_source'=>'manual',
        'version'=>(int)$price['current_version'],'website_key'=>''
    ]));
}
/** Reuse an explicit one-unit draft, without discarding entered price or packaging. */
function rpl_unit_draft_body(array $source,array $target,array $site,int $pid,int $approvedId=0):array {
    if((int)($source['id']??0)!==$approvedId||(!empty($target['id'])&&(int)$target['id']!==$approvedId))throw new DomainException('This unit has approved pricing. Use Link Website on its existing row to preserve its pricing version.');
    $body=array_merge($source,$target);
    $sourcePrice=$source['selling_price_inc_vat']??'';$targetPrice=$target['selling_price_inc_vat']??'';
    if($sourcePrice!==''&&$sourcePrice!==null){
        if($approvedId&&($target['selling_price_source']??'')==='manual'&&($targetPrice===''||$targetPrice===null))throw new DomainException('The website worksheet has an explicitly cleared working price. Review it alongside the approved price before linking.');
        if((!$approvedId||($target['selling_price_source']??'')!=='website')&&$targetPrice!==''&&$targetPrice!==null&&abs((float)$sourcePrice-(float)$targetPrice)>0.000001)throw new DomainException('The supplier row and website row have different working prices. Make them agree before linking; neither price was changed.');
        $body['selling_price_inc_vat']=$sourcePrice;
        $body['selling_price_source']=$source['selling_price_source']??'manual';
    }
    $packFields=['packaging_mode','packaging_setup_id','packaging_material_id','packaging_manual_cost','packaging_confirmed'];
    if($approvedId||!empty($source['packaging_confirmed'])){
        if(!empty($target['packaging_confirmed'])||($approvedId&&(!empty($target['packaging_material_id'])||!empty($target['packaging_setup_id'])||($target['packaging_manual_cost']??'')!==''))){
            $mode=$source['packaging_mode']??'setup';
            $identity=['setup'=>'packaging_setup_id','material'=>'packaging_material_id','manual'=>'packaging_manual_cost'][$mode]??null;
            if($mode!==($target['packaging_mode']??'setup')||($identity&&abs((float)($source[$identity]??0)-(float)($target[$identity]??0))>0.000001))throw new DomainException('The supplier row and website row have different packaging choices. Review those choices before linking; both rows are preserved.');
        }
        foreach($packFields as $field)$body[$field]=$source[$field]??($field==='packaging_mode'?'setup':null);
    }
    if($approvedId){
        $body['id']=$approvedId;
        $body['version']=$source['version'];
        $body['effective_date']=$source['effective_date'];
    }
    return array_merge($body,['product_id'=>$pid,'size_conversion_id'=>$source['size_conversion_id'],'website_key'=>$site['product_id'].':'.$site['variation_id'],'website_confirmed'=>true,'website_origin'=>true,'manual_name'=>'','source_token'=>'']);
}
function rpl_preview(PDO $pdo,array $input,array $settings,?array $sources=null): array {
    $pid=(int)($input['product_id']??0);$parent=(int)($input['website_product_id']??0);$variation=rpl_variation($input);$s=$sources??rpm_sources($pdo);$p=rpm_find($s['products'],'id',$pid);
    if(isset($p['piece_item']))throw new DomainException('Use Pack sizes in Supplier Costs to verify this variation.');
    if(!$p||!$p['landed_cost_id'])throw new DomainException('Choose a supplier product with an approved cost source.');
    $sites=array_values(array_filter($s['website'],function($w)use($parent,$variation){return rpl_in_scope($parent,$variation,(int)$w['product_id'],(int)$w['variation_id']);}));
    foreach($sites as $site)if(!empty($site['pack_reserved']))throw new DomainException('This variation already has a pack mapping.');
    if(!$parent||!$sites)throw new DomainException('Choose a product from the latest website catalogue.');
    if(!empty($p['woo_product_id']) && ((int)$p['woo_product_id']!==$parent || (int)($p['woo_variation_id']??0)!==$variation))throw new DomainException('This supplier product already has a different website identity. Remove its current link before changing the linked variation or scope.');
    foreach($s['products'] as $other)if((int)$other['id']!==$pid && (int)($other['woo_product_id']??0)===$parent && (!$variation || empty($other['woo_variation_id']) || (int)$other['woo_variation_id']===$variation))throw new DomainException('The selected website variation or product already uses another supplier cost. Review its existing link first.');
    $q=$pdo->prepare('SELECT * FROM cw_retail_prices WHERE active=1 AND (product_id=? OR woo_product_id=?) ORDER BY id');
    $q->execute([$pid,$parent]);$prices=$q->fetchAll();$relevantPrices=[];$approvedUnit=[];$approvedId=0;
    $singleUnit=count($sites)===1&&in_array($p['costing_basis'],['count','ready_made'],true)
        &&($variation>0||($sites[0]['product_type']??'')==='simple');
    foreach($prices as $price){
        $inScope=rpl_in_scope($parent,$variation,(int)$price['woo_product_id'],(int)($price['woo_variation_id']??0));
        if($inScope && (int)$price['product_id']!==$pid)throw new DomainException('A website size already has saved pricing for another cost product. Its history is protected; reconcile that link first.');
        if((int)$price['product_id']===$pid || $inScope)$relevantPrices[]=$price;
        if((int)$price['product_id']===$pid && !empty($price['woo_product_id']) && !$inScope)throw new DomainException('This supplier product already has saved sizes linked outside this selection. Review those links first.');
        if((int)$price['product_id']===$pid && empty($price['woo_product_id'])){
            if($singleUnit&&(string)$price['size_conversion_id']==='0'){
                if($approvedId)throw new DomainException('Multiple approved prices exist for this unit. Review their pricing history before linking.');
                $approvedId=(int)$price['id'];
                $approvedUnit=rpl_saved_unit_body($pdo,$price);
            }else rpl_check_internal_size($price['size_conversion_id']??null,$sites,$s,$p);
        }
    }
    if($approvedId)foreach($relevantPrices as $price){
        if(rpl_in_scope($parent,$variation,(int)$price['woo_product_id'],(int)($price['woo_variation_id']??0)))throw new DomainException('The website unit already has another active pricing record. Review the two prices before linking.');
    }
    $drafts=[];$preservedDrafts=[];$unitDrafts=[];$unitMoves=[];$unitArchives=[];
    foreach($pdo->query('SELECT * FROM cw_retail_sheet_drafts WHERE active=1 ORDER BY id')->fetchAll() as $draft){
        $b=json_decode($draft['payload_json'],true)?:[];
        $inScope=rpl_in_scope($parent,$variation,rpl_parent($b),(int)(explode(':',(string)($b['website_key']??''))[1]??0));
        if((int)($b['product_id']??0)===$pid && !empty($b['website_key']) && !$inScope)throw new DomainException('An existing supplier row is linked outside this selection. Its values and history must be reviewed first.');
        if(!$inScope && !((int)($b['product_id']??0)===$pid && empty($b['website_key'])))continue;
        if($inScope && !empty($b['product_id']) && (int)$b['product_id']!==$pid)throw new DomainException('A website row is already linked to another supplier product. Review it before applying a match.');
        if($approvedId&&$inScope&&($b['size_conversion_id']??'')!==''&&(string)$b['size_conversion_id']!=='0')throw new DomainException('The website worksheet has a different size. Review that size before linking the approved unit price.');
        if(empty($b['website_key'])&&!rpl_placeholder($b)){
            if((string)($b['size_conversion_id']??'')==='0'&&in_array($p['costing_basis'],['count','ready_made'],true)&&(int)($b['id']??0)===$approvedId&&count($sites)===1){
                if($approvedId&&(int)($b['version']??0)!==(int)$approvedUnit['version'])throw new DomainException('The worksheet has an older version of the approved price. Refresh and review the price before linking.');
                $owner=(int)$draft['owner_id'];
                if(isset($unitDrafts[$owner]))throw new DomainException('There is more than one saved internal unit row. Review those rows before linking; no values were changed.');
                $unitDrafts[$owner]=$draft;continue;
            }
            rpl_check_internal_size($b['size_conversion_id']??null,$sites,$s,$p);
            $preservedDrafts[]=$draft;continue; // Never archive or rewrite an entered standalone row.
        }
        $drafts[]=$draft;
    }
    foreach($unitDrafts as $owner=>$draft){
        $target=[];$targetId=null;$key=$sites[0]['product_id'].':'.$sites[0]['variation_id'];
        foreach($drafts as $candidate){$cb=json_decode($candidate['payload_json'],true)?:[];if((int)$candidate['owner_id']===$owner&&($cb['website_key']??'')===$key){
            if($targetId!==null)throw new DomainException('More than one website draft exists. Review the duplicate drafts before linking.');
            $target=$cb;$targetId=(int)$candidate['id'];
        }}
        $unitMoves[(int)$draft['id']]=rpl_unit_draft_body(json_decode($draft['payload_json'],true)?:[],$target,$sites[0],$pid,$approvedId);
        if($targetId!==null)$unitArchives[$targetId]=true;
        $drafts[]=$draft;
    }
    // A website-only draft may exist for an owner who has no supplier-side draft.
    if($approvedId)foreach($drafts as $draft){
        $id=(int)$draft['id'];$b=json_decode($draft['payload_json'],true)?:[];
        if(empty($b['website_key'])||isset($unitArchives[$id]))continue;
        $unitMoves[$id]=rpl_unit_draft_body($approvedUnit,$b,$sites[0],$pid,$approvedId);
    }
    $rows=[];$savedRows=[];
    foreach(rpm_saved_rows($pdo,$s,$settings,$parent,$variation) as $saved){
        if(empty($saved['saved'])||empty($saved['website_key']))continue;
        [$savedParent,$savedVariation]=explode(':',$saved['website_key']);
        if(rpl_in_scope($parent,$variation,(int)$savedParent,(int)$savedVariation))$savedRows[$saved['website_key']]=$saved;
    }
    unset($s['unlinked'][$parent]);foreach($sites as $site)unset($s['unlinked_variations'][$parent.':'.$site['variation_id']]); // Explicit preview only; save still requires its token and confirmation.
    foreach($sites as $site){
        $key=$site['product_id'].':'.$site['variation_id'];$size=rpm_site_size($site,rpm_sizes($s,$p));
        if($size===null&&in_array($p['costing_basis'],['count','ready_made'],true))$size=0;
        $body=['product_id'=>$pid,'size_conversion_id'=>$size,'website_key'=>$key,'website_confirmed'=>true,'selling_price_inc_vat'=>$site['active_price_inc_vat'],'packaging_mode'=>'setup'];
        $body=array_merge($body,$site['retained_body']??[],['product_id'=>$pid,'website_key'=>$key]);
        if($approvedId)$body=array_merge($body,$approvedUnit,['website_key'=>$key,'website_confirmed'=>true]);
        if(isset($savedRows[$key]))$body=array_merge($body,$savedRows[$key]);
        foreach($drafts as $draft){$b=json_decode($draft['payload_json'],true)?:[];if(($b['website_key']??'')===$key && (int)$draft['owner_id']===rp_user()['id'])$body=array_merge($b,['product_id'=>$pid,'size_conversion_id'=>($b['size_conversion_id']??'')!==''?$b['size_conversion_id']:$size]);}
        foreach($drafts as $draft)if((int)$draft['owner_id']===rp_user()['id']&&isset($unitMoves[(int)$draft['id']]))$body=array_merge($body,$unitMoves[(int)$draft['id']]);
        $row=rps_row($body,$s,$settings);
        $rows[]=['website_key'=>$key,'name'=>$site['product_name'],'variation'=>$site['variation_name'],'size'=>$row['size_label']??'Size Required','contents_cost'=>$row['product_cost_per_unit']??null,'working_price'=>$row['selling_price_inc_vat']??null,'packaging_missing'=>($row['packaging_cost_ex_vat']??null)===null,'issues'=>$row['issues']??[]];
    }
    $token=hash('sha256',json_encode([$variation,$p,$sites,$s['sizes'],$s['setups'],$s['materials'],$relevantPrices,$drafts,$preservedDrafts,$approvedUnit,$unitMoves,$savedRows,$settings]));
    $websiteText=$sites[0]['product_name'].' '.($sites[0]['category']??'');$supplierText=$p['product_name'].' '.($p['product_category']??'');
    $warning=(bool)preg_match('/fragrance|parfum|perfume/i',$websiteText)!==(bool)preg_match('/fragrance|parfum|perfume/i',$supplierText)?'Possible product-type mismatch: fragrance and essential oil are not interchangeable. Check the product and grade carefully.':'';
    if($approvedId||$unitMoves)$warning=trim($warning.' The existing 1-unit row will be reused. Its entered price and confirmed packaging are preserved.');
    return ['ok'=>true,'product_id'=>$pid,'website_product_id'=>$parent,'website_variation_id'=>$variation,'supplier_product'=>$p['product_name'],'short_code'=>$p['short_code'],'supplier'=>$p['supplier_name'],'website_product'=>$sites[0]['product_name'],'cost_per_base'=>$p['landed_cost_per_base'],'base_unit'=>$p['base_unit'],'rows'=>$rows,'token'=>$token,'drafts'=>$drafts,'approved_price_id'=>$approvedId,'unit_moves'=>$unitMoves,'unit_archives'=>$unitArchives,'warning'=>$warning];
}

/** Audited undo of a whole-product match; purchase and price versions are immutable. */
function rpl_unlink_preview(PDO $pdo,array $input,array $settings):array {
    $pid=(int)($input['product_id']??0);$parent=(int)($input['website_product_id']??0);$variation=rpl_variation($input);$s=rpm_sources($pdo);$p=rpm_find($s['products'],'id',$pid);
    if(!$p||!$parent||(int)($p['woo_product_id']??0)!==$parent||(int)($p['woo_variation_id']??0)!==$variation)throw new DomainException('Choose the currently confirmed supplier link and variation. Reload if it has changed.');
    $sites=array_values(array_filter($s['website'],function($w)use($parent,$variation){return rpl_in_scope($parent,$variation,(int)$w['product_id'],(int)$w['variation_id']);}));
    $q=$pdo->prepare('SELECT * FROM cw_retail_prices WHERE active=1 AND woo_product_id=? AND (?=0 OR woo_variation_id=?) ORDER BY id');$q->execute([$parent,$variation,$variation]);$prices=$q->fetchAll();$bodies=[];
    foreach($prices as $price){
        if((int)$price['product_id']!==$pid)throw new DomainException('This website product has conflicting saved supplier identities. No records changed; review the conflicting prices first.');
        $q=$pdo->prepare('SELECT * FROM cw_retail_price_versions WHERE retail_price_id=? AND version_no=?');$q->execute([$price['id'],$price['current_version']]);$v=$q->fetch();
        if(!$v)throw new DomainException('A pricing version is missing. No link will be removed.');
        $source=json_decode($v['source_json'],true)?:[];$key=$parent.':'.($price['woo_variation_id']??0);
        $bodies[$key]=rps_body(array_merge($source,$price,['id'=>0,'version'=>0,'product_id'=>0,'manual_basis'=>$p['costing_basis'],'website_origin'=>true,'website_key'=>$key,'selling_price_inc_vat'=>$v['selling_price_inc_vat'],'source_token'=>'']));
    }
    $drafts=[];foreach($pdo->query('SELECT * FROM cw_retail_sheet_drafts WHERE active=1 ORDER BY id')->fetchAll() as $draft){$b=json_decode($draft['payload_json'],true)?:[];if(rpl_in_scope($parent,$variation,rpl_parent($b),(int)(explode(':',(string)($b['website_key']??''))[1]??0))){if(!empty($b['product_id'])&&(int)$b['product_id']!==$pid)throw new DomainException('A draft uses another supplier identity. Resolve the conflicting draft first.');$drafts[]=$draft;}}
    $rows=[];foreach($sites as $site){$key=$parent.':'.$site['variation_id'];$body=$bodies[$key]??($site['retained_body']??[]);foreach($drafts as $draft){$b=json_decode($draft['payload_json'],true)?:[];if(($b['website_key']??'')===$key&&(int)$draft['owner_id']===rp_user()['id'])$body=$b;}$rows[]=['website_key'=>$key,'variation'=>$site['variation_name'],'working_price'=>$body['selling_price_inc_vat']??$site['active_price_inc_vat']];}
    $token=hash('sha256',json_encode([$p,$sites,$prices,$bodies,$drafts]));
    return ['ok'=>true,'product_id'=>$pid,'website_product_id'=>$parent,'website_variation_id'=>$variation,'supplier_product'=>$p['product_name'],'website_product'=>$sites[0]['product_name']??('Website product #'.$parent),'rows'=>$rows,'token'=>$token,'product'=>$p,'prices'=>$prices,'drafts'=>$drafts,'retained_bodies'=>$bodies];
}
function rpl_unlink(PDO $pdo,array $input,array $settings):array {
    if(empty($input['confirmed']))throw new DomainException('Confirm removal after reviewing the affected website sizes.');
    $reason=trim((string)($input['reason']??''));if($reason===''||strlen($reason)>1000)throw new DomainException('Enter a short reason for correcting this supplier link.');
    $pdo->beginTransaction();try{
        $pdo->query("SELECT setting_value FROM cw_settings WHERE setting_key='retail_low_margin_threshold' FOR UPDATE")->fetch();
        $q=$pdo->prepare('SELECT id FROM cw_cost_products WHERE id=? FOR UPDATE');$q->execute([(int)($input['product_id']??0)]);
        $plan=rpl_unlink_preview($pdo,$input,$settings);
        if(!hash_equals($plan['token'],(string)($input['token']??'')))throw new DomainException('The link or pricing changed. Preview the removal again.');
        $actor=rp_user();$pid=$plan['product_id'];$parent=$plan['website_product_id'];
        $pdo->prepare('UPDATE cw_cost_products SET woo_product_id=NULL,woo_variation_id=NULL WHERE id=?')->execute([$pid]);
        foreach($plan['prices'] as $price){
            $pdo->prepare('UPDATE cw_retail_prices SET active=0 WHERE id=?')->execute([$price['id']]);
            $pdo->prepare('INSERT INTO cw_retail_price_audit(retail_price_id,action_key,before_json,after_json,actor_id,actor_name) VALUES(?,?,?,?,?,?)')->execute([$price['id'],'supplier_link_removed',json_encode($price),json_encode(['reason'=>$reason,'website_product_id'=>$parent,'history_preserved'=>true]),$actor['id'],$actor['name']]);
        }
        foreach($plan['drafts'] as $draft){
            $before=json_decode($draft['payload_json'],true)?:[];$body=array_merge($before,['product_id'=>0,'id'=>0,'version'=>0,'manual_basis'=>$plan['product']['costing_basis'],'website_origin'=>true,'source_token'=>'']);
            $event=['action'=>'supplier_cost_unlinked','at'=>gmdate('c'),'actor_id'=>$actor['id'],'reason'=>$reason,'before'=>$before,'body'=>$body];
            $pdo->prepare("UPDATE cw_retail_sheet_drafts SET payload_json=?,pricing_id=NULL,state_key='draft',note_text='Supplier Cost Missing — select the correct supplier link.',revision=revision+1,mutation_id='',mutation_hash='',response_json=NULL,history_json=JSON_ARRAY_APPEND(COALESCE(history_json,'[]'),'$',JSON_EXTRACT(?,'$')) WHERE id=?")->execute([json_encode($body),json_encode($event),$draft['id']]);
        }
        cw_supplier_cost_audit($pdo,'cost_product',$pid,'website_cost_unlinked',['product'=>$plan['product'],'prices'=>$plan['prices']],['website_product_id'=>$parent,'website_variation_id'=>$plan['website_variation_id'],'reason'=>$reason,'retained_bodies'=>$plan['retained_bodies'],'variation_keys'=>array_column($plan['rows'],'website_key')]);
        $pdo->commit();return ['ok'=>true,'message'=>'Supplier link removed. Working prices and history are preserved. Select the correct supplier link to restore current costs and margins.'];
    }catch(Throwable $e){if($pdo->inTransaction())$pdo->rollBack();throw $e;}
}
function rpl_save(PDO $pdo,array $input,array $settings): array {
    if(empty($input['confirmed']))throw new DomainException('Confirm that the supplier material and website product are the same product and grade.');
    $pdo->beginTransaction();
    try{
        $pdo->query("SELECT setting_value FROM cw_settings WHERE setting_key='retail_low_margin_threshold' FOR UPDATE")->fetch();
        $q=$pdo->prepare('SELECT * FROM cw_cost_products WHERE id=? FOR UPDATE');$q->execute([(int)($input['product_id']??0)]);$before=$q->fetch();
        $sites=rpm_sources($pdo);
        $plan=rpl_preview($pdo,$input,$settings,$sites);
        if(!hash_equals($plan['token'],(string)($input['token']??'')))throw new DomainException('The catalogue, pricing or cost source changed. Preview the match again before confirming.');
        $pid=$plan['product_id'];$parent=$plan['website_product_id'];
        $pdo->prepare('UPDATE cw_cost_products SET woo_product_id=?,woo_variation_id=? WHERE id=?')->execute([$parent,$plan['website_variation_id'],$pid]);
        $actor=rp_user();
        if($plan['approved_price_id']){
            $priceId=$plan['approved_price_id'];
            $link=$pdo->prepare('UPDATE cw_retail_prices SET woo_product_id=?,woo_variation_id=?,updated_by=?,updated_by_name=? WHERE id=? AND active=1 AND COALESCE(woo_product_id,0)=0');
            $link->execute([$parent,$plan['website_variation_id']?:null,$actor['id'],$actor['name'],$priceId]);
            if($link->rowCount()!==1)throw new DomainException('The unit price changed. Preview the match again.');
            $pdo->prepare('INSERT INTO cw_retail_price_audit(retail_price_id,action_key,before_json,after_json,actor_id,actor_name) VALUES(?,?,?,?,?,?)')->execute([$priceId,'supplier_cost_linked',json_encode(['website_key'=>'']),json_encode(['website_key'=>$plan['rows'][0]['website_key']]),$actor['id'],$actor['name']]);
        }
        foreach($plan['drafts'] as $draft){
            $b=json_decode($draft['payload_json'],true)?:[];$archive=empty($b['website_key']);
            if(isset($plan['unit_moves'][(int)$draft['id']])){$b=$plan['unit_moves'][(int)$draft['id']];$archive=false;}
            if(isset($plan['unit_archives'][(int)$draft['id']]))$archive=true;
            if(!$archive){$b['product_id']=$pid;$b['website_confirmed']=true;$b['source_token']='';
                if(($b['size_conversion_id']??'')===''){foreach($sites['website'] as $site)if($site['product_id'].':'.$site['variation_id']===$b['website_key'])$b['size_conversion_id']=in_array($before['costing_basis'],['count','ready_made'],true)?0:rpm_site_size($site,rpm_sizes($sites,$before));}
            }
            $event=['action'=>'supplier_cost_linked','at'=>gmdate('c'),'actor_id'=>$actor['id'],'before'=>json_decode($draft['payload_json'],true),'body'=>$b,'archived_placeholder'=>$archive];
            $pdo->prepare("UPDATE cw_retail_sheet_drafts SET payload_json=?,pricing_id=?,revision=revision+1,active=?,mutation_id='',mutation_hash='',response_json=NULL,history_json=JSON_ARRAY_APPEND(COALESCE(history_json,'[]'),'$',JSON_EXTRACT(?,'$')) WHERE id=?")->execute([json_encode($b),!empty($b['id'])?$b['id']:$draft['pricing_id'],$archive?0:1,json_encode($event),$draft['id']]);
        }
        cw_supplier_cost_audit($pdo,'cost_product',$pid,'website_cost_linked',$before,['website_product_id'=>$parent,'website_variation_id'=>$plan['website_variation_id'],'variation_keys'=>array_column($plan['rows'],'website_key')]);
        $pdo->commit();return ['ok'=>true,'message'=>$plan['website_variation_id']?'Supplier cost linked to the selected variation only. Other variations, website prices and history were not changed.':'Supplier cost linked to the website product and its sizes. Website prices and historical pricing were not changed.'];
    }catch(Throwable $e){if($pdo->inTransaction())$pdo->rollBack();throw $e;}
}
