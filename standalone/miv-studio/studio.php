<?php
declare(strict_types=1);
require_once __DIR__.'/bootstrap.php';
require_role('owner_admin');
header('Cache-Control: private, no-store');
?>
<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#f6f5ef"><title>MIV Shipping</title>
<link rel="stylesheet" href="/assets/css/studio.css?v=<?=substr(hash_file('sha256',__DIR__.'/assets/css/studio.css'),0,12)?>">
</head><body data-owner="<?=(int)current_user()['id']?>" data-csrf="<?=h(csrf())?>">
<div id="app"><main class="tracker"><div class="card pad">Loading your orders…</div></main></div>
<dialog id="sheet"></dialog><div id="toast" role="status"></div>
<template id="art"><!--ART--></template>
<script defer src="/assets/js/studio-pdf-4.2.1.js"></script>
<script defer src="/assets/js/studio.js?v=<?=substr(hash_file('sha256',__DIR__.'/assets/js/studio.js'),0,12)?>"></script>
</body></html>
