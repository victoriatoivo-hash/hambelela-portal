<?php
declare(strict_types=1);
require_once __DIR__.'/bootstrap.php';
require_role('owner_admin');
header('Cache-Control: private, no-store');
?>
<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>CHIN · My orders</title>
<link rel="stylesheet" href="/assets/css/planner.css?v=<?=substr(hash_file('sha256',__DIR__.'/assets/css/planner.css'),0,12)?>">
</head>
<body data-owner="<?=(int)current_user()['id']?>" data-csrf="<?=h(csrf())?>"><header id="home"><div class="identity"><span class="brandmark" aria-hidden="true">Ch</span><div><small>Welcome back</small><strong>CHIN Shipping</strong></div></div><nav class="review-tools"><a href="/?classic=1#budgets">Budget</a><a href="/?classic=1#quote">Shipping tools</a></nav></header>
<main class="shell"><div class="top"><div><h1>My orders</h1><p class="muted">Manage quotes, record payments and track shipments.</p></div><button disabled id="newQuote" aria-label="Add a quote" class="primary">Add a quote</button></div>
<nav class="counters" id="counters" aria-label="Filter orders"></nav><div class="layout"><aside id="jobList"><h2>Order list</h2><input id="search" class="search" type="search" aria-label="Search orders" placeholder="Search name or reference"><div id="jobs" class="jobs"></div></aside><div><div id="detail"></div><p role="status" class="status" id="status">Loading orders…</p></div></div></main><nav class="bottomnav" aria-label="Jump to section"><a href="#home"><i class="navicon" aria-hidden="true">⌂</i>Home</a><a href="#jobList"><i class="navicon" aria-hidden="true">☷</i>Orders</a><a href="#documents"><i class="navicon" aria-hidden="true">≡</i>Documents</a><a href="#shipment"><i class="navicon" aria-hidden="true">➜</i>Shipment</a></nav>
<dialog id="modal"><div class="dlg"><div class="heading"><h2 id="dialogTitle"></h2><button id="close" aria-label="Close dialog">Close</button></div><div id="dialogBody"></div><p class="error" id="dialogError" role="alert"></p></div></dialog>
<script src="/assets/js/planner.js?v=<?=substr(hash_file('sha256',__DIR__.'/assets/js/planner.js'),0,12)?>"></script></body></html>
