<?php
declare(strict_types=1);

// Presentation only: the entry point supplies the existing, permission-filtered
// routes and metrics. Never query or mutate business data from this template.
if (empty($roleKey) || $roleKey === 'guest') { return; }
require_once __DIR__ . '/ess-inspiration.php';
require_once __DIR__ . '/ess-navigation.php';
$essNow = new DateTimeImmutable('now', new DateTimeZone('Africa/Windhoek'));
$essInspiration = ess_daily_inspiration($essNow);
$essFirstName = explode(' ', trim($headerUserName))[0] ?: 'there';
$essHour = (int) $essNow->format('G');
$essGreeting = $essHour < 12 ? 'Good morning' : ($essHour < 18 ? 'Good afternoon' : 'Good evening');
$essEscape = static fn($value): string => htmlspecialchars((string) $value, ENT_QUOTES, 'UTF-8');
$essQuickLinks = [
    ['Packing List', '/apps/operations/consignments.php', 'package-open'],
    ['Courier waybills', '/apps/operations/courier.php', 'truck'],
    ['System Issues Log', '/apps/operations/system-issues.php', 'circle-help'],
    ['My account', '/apps/operations/my-account.php', 'user-round'],
];
if ($roleKey !== 'owner_admin') {
    // Use exactly the current profile's already-filtered dashboard destinations.
    $essShellApps = ess_shell_apps();
    $essAllowedPaths = array_column($apps, 'href');
    $essQuickLinks = array_values(array_filter($essQuickLinks, static fn(array $link): bool =>
        $link[1] === '/apps/operations/my-account.php' || in_array(BASE_URL.$link[1], $essAllowedPaths, true)));
}
?>
<?php if($roleKey==='delivery_driver'){$essQuickLinks=[['My deliveries','/apps/delivery/index.php','bike'],['Notifications','/notifications.php','bell'],['My account','/profile.php','user-round']];} ?>
<?php include __DIR__.'/ess-sidebar.php'; ?>
<?php
// Owner dashboard shortcuts: presentation only; existing destinations enforce access.
if ($roleKey === 'owner_admin') {
    $essOwnerShortcuts = [
        ['name'=>'Bookkeeping', 'accent'=>'Accounts', 'desc'=>'daily cash records and bookkeeping', 'icon'=>'book-open', 'href'=>BASE_URL.'/apps/operations/bookkeeping.php'],
        ['name'=>'Orders Board', 'accent'=>'Operations', 'desc'=>'customer orders, payments and packing status', 'icon'=>'clipboard-list', 'href'=>BASE_URL.'/apps/operations/orders-board.php'],
        ['name'=>'Task Management', 'accent'=>'Operations', 'desc'=>'assign, review and follow up on tasks', 'icon'=>'list-checks', 'href'=>BASE_URL.'/apps/operations/checklists.php'],
        ['name'=>'Product Pricing', 'desc'=>'product costs, packaging and profit margins', 'icon'=>'tags', 'href'=>BASE_URL.'/apps/cost-manager/product-pricing.php'],
    ];
    $essShortcutPaths = array_column($essOwnerShortcuts, 'href');
    $apps = array_values(array_filter($apps, static fn(array $app): bool => !in_array($app['href'], $essShortcutPaths, true)));
    $essShortcutPosition = count($apps);
    foreach ($apps as $essAppIndex => $essApp) {
        if ($essApp['name'] === 'Acknowledgments') {
            $essShortcutPosition = $essAppIndex + 1;
            break;
        }
    }
    array_splice($apps, $essShortcutPosition, 0, $essOwnerShortcuts);
}
// End owner dashboard shortcuts.

// Keep the POS launcher next to the existing, permission-filtered Orders card.
// The staff sign-in flow verifies the current portal identity.
$essModuleCards = array_values($apps);
$essPosUrl = 'https://hambelelaorganic.com/?hpos_staff=start';
$essDashboardUrls = array_column($essModuleCards, 'href');
$essOrdersIndex = array_search(BASE_URL.'/apps/operations/orders-board.php', $essDashboardUrls, true);
if ($essOrdersIndex !== false && !in_array($essPosUrl, $essDashboardUrls, true)) {
    array_splice($essModuleCards, $essOrdersIndex + 1, 0, [[
        'name' => 'POS',
        'desc' => 'Point of sale for in-store sales and payments',
        'icon' => 'shopping-cart',
        'href' => $essPosUrl,
    ]]);
}
?>
<main id="ess-main" class="workspace ess-dashboard-main<?= !empty($driverMobileProfile) ? ' driver-dashboard' : '' ?>" tabindex="-1">
    <?php include __DIR__.'/ess-topbar.php'; ?>
    <?php if (!empty($driverMobileProfile)): ?>
    <header class="driver-dashboard-heading"><span>HAMBELELA DELIVERY</span><h1>My Dashboard</h1><p>Your deliveries, updates and account.</p></header>
    <section class="driver-dashboard-apps" aria-label="Driver applications">
    <?php foreach (\Hambelela\Delivery\DriverMobile::links() as [$label,$path,$icon,$description]): if ($label === 'Dashboard') continue; ?>
      <a class="driver-dashboard-app" href="<?= $essEscape(BASE_URL.$path) ?>"><i data-lucide="<?= $essEscape($icon) ?>" aria-hidden="true"></i><h2><?= $essEscape($label) ?></h2><p><?= $essEscape($description) ?></p></a>
    <?php endforeach; ?>
    </section>
    <?php endif; ?>
    <section class="ess-hero ess-single-thought" aria-label="Today’s Thought" data-ess-inspiration data-date="<?= $essNow->format('Y-m-d') ?>">
        <div class="ess-inspiration-block" data-ess-verse-panel<?= $essInspiration['type'] !== 'verse' ? ' hidden' : '' ?>><div class="ess-inspiration-label">TODAY’S THOUGHT</div><blockquote class="ess-daily-verse" data-ess-verse>“<?= $essEscape($essInspiration['verse']['text']) ?>”</blockquote><div class="ess-verse-reference" data-ess-reference><?= $essEscape($essInspiration['verse']['reference']) ?> · KJV</div></div>
        <div class="ess-inspiration-block" data-ess-quote-panel<?= $essInspiration['type'] !== 'quote' ? ' hidden' : '' ?>><div class="ess-inspiration-label">TODAY’S THOUGHT</div><blockquote class="ess-daily-verse" data-ess-quote>“<?= $essEscape($essInspiration['quote']['text']) ?>”</blockquote><a class="ess-quote-author" data-ess-author href="<?= $essEscape($essInspiration['quote']['source']) ?>" target="_blank" rel="noopener noreferrer"><?= $essEscape($essInspiration['quote']['author']) ?></a></div>
    </section>
    <?php if($roleKey==='delivery_driver'): ?>
    <section class="ess-panel ess-performance" aria-labelledby="driver-summary-title"><header class="ess-panel-header"><h2 id="driver-summary-title" class="ess-panel-title">My delivery day</h2><a class="ess-panel-link" href="<?=BASE_URL?>/apps/delivery/index.php">Open Delivery</a></header>
    <?php if($dashboardDelivery!==null): ?><div class="ess-performance-grid">
    <?php foreach(['today'=>'Today','urgent'=>'Urgent','out_for_delivery'=>'Out for delivery','awaiting_reconciliation'=>'Awaiting handover','completed_today'=>'Completed today'] as $key=>$label): ?><article class="ess-stat"><span class="ess-stat-icon"><i data-lucide="bike" aria-hidden="true"></i></span><div><div class="ess-stat-label"><?=$essEscape($label)?></div><div class="ess-stat-value"><?=(int)$dashboardDelivery['metrics'][$key]?></div></div></article><?php endforeach; ?></div>
    <div class="ess-activity-list"><?php foreach($dashboardDelivery['activity'] as $event): ?><a class="ess-activity-item" href="<?=BASE_URL?>/apps/delivery/index.php"><span><?=$essEscape($event['public_reference'])?> · <?=$essEscape(str_replace('_',' ',$event['event_type']))?></span><time class="ess-activity-time"><?=$essEscape((new DateTimeImmutable($event['created_at'],new DateTimeZone('UTC')))->setTimezone(new DateTimeZone('Africa/Windhoek'))->format('d M H:i'))?></time></a><?php endforeach; ?><?php if(!$dashboardDelivery['activity']):?><p class="ess-empty">No delivery activity yet.</p><?php endif; ?></div>
    <?php else: ?><p class="ess-empty">Your delivery summary is unavailable. Contact your administrator.</p><?php endif; ?></section>
    <?php endif; ?>
    <div class="ess-section-heading"><h2>Business modules</h2><span>Everything you need, in one place</span></div>
    <section class="ess-module-grid" id="ess-modules" aria-label="Business apps">
        <?php foreach ($essModuleCards as $index => $app): ?>
        <a class="ess-module-card" data-ess-module data-ess-accent="<?= $essEscape($app['accent'] ?? $app['name']) ?>" data-search="<?= $essEscape($app['name'] . ' ' . $app['desc']) ?>" href="<?= $essEscape($app['href']) ?>" style="--ess-order:<?= (int) $index ?>" aria-label="<?= $essEscape($app['name'] . ' — ' . $app['desc']) ?>">
            <span class="ess-module-icon"><i data-lucide="<?= $essEscape($app['icon']) ?>" aria-hidden="true"></i></span>
            <h3><?= $essEscape($app['name']) ?></h3><p><?= $essEscape($app['desc']) ?></p>
            <?php if ($app['name'] === 'Marketing' && !empty($dashboardMarketingAssigned)): ?><span class="ess-module-badge" aria-label="<?= (int)$dashboardMarketingAssigned ?> assigned Marketing items"><?= (int)$dashboardMarketingAssigned ?></span><?php endif; ?>
            <?php if ($app['name'] === 'Tasks' && !empty($dashboardTaskCount)): ?><span class="ess-module-badge" aria-label="<?= (int)$dashboardTaskCount ?> incomplete tasks"><?= $dashboardTaskCount > 99 ? '99+' : (int)$dashboardTaskCount ?></span><?php endif; ?>
            <?php if ($app['name'] === 'Packing List'): ?><span class="ess-module-badge<?= $dashboardPackingUnread > 0 ? '' : ' is-hidden' ?>" data-packing-unread-badge<?= $dashboardPackingUnread > 0 ? '' : ' hidden' ?> aria-label="<?= $dashboardPackingUnread ?> unread Packing List items"><?= $dashboardPackingUnread > 99 ? '99+' : $dashboardPackingUnread ?></span><?php endif; ?>
            <?php if ($app['name'] === 'System Issues Log' && !empty($app['badge'])): ?><span class="ess-module-badge<?= !empty($app['needs_information']) ? ' ess-needs-information' : '' ?>" aria-label="<?= (int) $app['badge'] ?> open system issues<?= !empty($app['needs_information']) ? ', information requested' : '' ?>"><?= (int) $app['badge'] > 99 ? '99+' : (int) $app['badge'] ?></span><?php endif; ?>
            <span class="ess-module-arrow" aria-hidden="true"><i data-lucide="arrow-up-right"></i></span>
        </a>
        <?php endforeach; ?>
    </section>
    <p class="ess-empty" data-ess-search-empty hidden>No modules match your search. Try another name.</p>
    <span class="ess-sr-only" data-ess-search-status role="status" aria-live="polite"></span>
    <?php if ($roleKey === 'owner_admin'): ?>
    <section class="ess-panel ess-performance" aria-labelledby="ess-marketing-title">
        <header class="ess-panel-header"><div><span class="ess-section-label">MARKETING</span><h2 id="ess-marketing-title" class="ess-panel-title">Performance this month</h2></div><a class="ess-panel-link" href="<?= BASE_URL ?>/apps/marketing/index.php?view=analytics">Open Marketing <i data-lucide="arrow-up-right" aria-hidden="true"></i></a></header>
        <?php if ($dashboardMarketing !== null): ?>
        <div class="ess-performance-grid">
            <?php $essMetrics = [
                ['Published', number_format($dashboardMarketing['published']), 'send'],
                ['Awaiting Approval', number_format($dashboardMarketing['awaiting']), 'clock-3'],
                ['Active Campaigns', number_format($dashboardMarketing['campaigns']), 'megaphone'],
                ['Ad Spend', 'N$ ' . number_format($dashboardMarketing['spend'], 2), 'wallet'],
                ['Attributed Sales', $dashboardMarketing['sales'] === null ? 'Not connected' : 'N$ ' . number_format($dashboardMarketing['sales'], 2), 'chart-no-axes-combined'],
            ]; foreach ($essMetrics as [$label, $value, $icon]): ?>
            <article class="ess-stat"><span class="ess-stat-icon"><i data-lucide="<?= $icon ?>" aria-hidden="true"></i></span><div><div class="ess-stat-label"><?= $label ?></div><div class="ess-stat-value"><?= $essEscape($value) ?></div></div></article>
            <?php endforeach; ?>
        </div>
        <?php else: ?><p class="ess-empty">Marketing data is currently unavailable. Open Marketing to check the latest information.</p><?php endif; ?>
    </section>
    <?php endif; ?>
    <div class="ess-lower-grid">
        <section class="ess-panel" aria-labelledby="ess-activity-title"><header class="ess-panel-header"><div><span class="ess-section-label">KEEP UP TO DATE</span><h2 class="ess-panel-title" id="ess-activity-title">Recent notifications</h2></div><a class="ess-panel-link" href="<?= BASE_URL ?>/notifications.php">View all <i data-lucide="arrow-up-right" aria-hidden="true"></i></a></header>
            <div class="ess-activity-list">
            <?php foreach ($headerNotificationLatest as $notice): ?>
                <a class="ess-activity-item" href="<?= $essEscape(($notice['action_link'] ?? '') ?: BASE_URL . '/notifications.php') ?>"><span class="ess-activity-avatar"><i data-lucide="bell" aria-hidden="true"></i></span><span><strong><?= $essEscape($notice['title'] ?? 'Notification') ?></strong><span class="ess-activity-text"><?= $essEscape($notice['message'] ?? '') ?></span></span><time class="ess-activity-time"><?= !empty($notice['created_at']) ? $essEscape(date('d M', strtotime($notice['created_at']))) : '' ?></time></a>
            <?php endforeach; ?>
            <?php if (!$headerNotificationLatest): ?><p class="ess-empty">You’re all caught up. New notifications will appear here.</p><?php endif; ?>
            </div>
        </section>
        <section class="ess-panel" aria-labelledby="ess-quick-title"><header class="ess-panel-header"><div><span class="ess-section-label">YOUR SHORTCUTS</span><h2 class="ess-panel-title" id="ess-quick-title">Quick links</h2></div><i data-lucide="arrow-up-right" aria-hidden="true"></i></header><div class="ess-quick-links">
            <?php foreach ($essQuickLinks as [$label, $path, $icon]): ?><a class="ess-quick-link" href="<?= BASE_URL . $path ?>"><i data-lucide="<?= $icon ?>" aria-hidden="true"></i><span><?= $label ?></span><i data-lucide="chevron-right" aria-hidden="true"></i></a><?php endforeach; ?>
        </div></section>
        <section class="ess-promo" aria-label="Essentials"><span class="ess-promo-small">GROWING WITH PURPOSE</span><h3>Small improvements.<br>Stronger systems.</h3><span class="ess-promo-foot">Hambelela Organic <i data-lucide="leaf" aria-hidden="true"></i></span></section>
    </div>
    <footer class="ess-page-footer"><span>essentials · Hambelela Organic</span><span>Built around your business.</span></footer>
</main>
<?php include __DIR__.'/ess-mobile-navigation.php'; ?>
<?php if ($roleKey !== 'owner_admin' && function_exists('portal_user_can_access_feature') && portal_user_can_access_feature('hr') && !empty($_SESSION['user']['id'])): ?>
<script defer data-popup="1" data-session="<?= hash('sha256', $_SESSION['user']['id'].'|'.($_SESSION['authenticated_at'] ?? '')) ?>" src="<?= BASE_URL ?>/apps/hr-portal/includes/notice-board.js?v=<?= filemtime(BASE_PATH . '/apps/hr-portal/includes/notice-board.js') ?>"></script>
<?php endif; ?>
<script type="application/json" id="ess-inspiration-data"><?= json_encode(ess_inspiration_catalog(), JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT | JSON_UNESCAPED_UNICODE) ?></script>
<script defer src="<?= BASE_URL ?>/assets/js/ess-dashboard.js?v=<?= filemtime(BASE_PATH . '/assets/js/ess-dashboard.js') ?>"></script>
