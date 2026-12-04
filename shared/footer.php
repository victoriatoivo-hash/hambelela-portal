<?php if (empty($portalViewBarCssLoadedInHead)): ?>
<link rel="stylesheet" href="<?= BASE_URL ?>/assets/css/portal-view-bar.css?v=<?= is_file(BASE_PATH . '/assets/css/portal-view-bar.css') ? (string) filemtime(BASE_PATH . '/assets/css/portal-view-bar.css') : (string) time() ?>-interactive8">
<?php endif; ?>
<!-- Keep responsive rules after every page-level and feature stylesheet. -->
<link rel="stylesheet" data-portal-responsive-final href="<?= BASE_URL ?>/assets/css/portal-responsive.css?v=<?= is_file(BASE_PATH . '/assets/css/portal-responsive.css') ? (string) filemtime(BASE_PATH . '/assets/css/portal-responsive.css') : (string) time() ?>-mobile-final3">
<script defer src="<?= BASE_URL ?>/assets/js/portal-view-bar.js?v=<?= is_file(BASE_PATH . '/assets/js/portal-view-bar.js') ? (string) filemtime(BASE_PATH . '/assets/js/portal-view-bar.js') : (string) time() ?>-interactive7"></script>
<script defer src="<?= BASE_URL ?>/assets/js/portal-responsive.js?v=<?= is_file(BASE_PATH . '/assets/js/portal-responsive.js') ? (string) filemtime(BASE_PATH . '/assets/js/portal-responsive.js') : (string) time() ?>"></script>
<?php if(function_exists('current_user') && in_array(current_user()['role_key']??'',['front_desk_admin','front_desk_admin_employee'],true) && is_file(BASE_PATH.'/shared/delivery/ReleaseFlags.php')): ?>
<?php require_once BASE_PATH.'/shared/delivery/ReleaseFlags.php'; if(defined('DELIVERY_ENABLED') && DELIVERY_ENABLED): ?>
<script defer src="<?=htmlspecialchars(BASE_URL,ENT_QUOTES)?>/assets/js/delivery-cashbook-reminder.js?v=<?=filemtime(BASE_PATH.'/assets/js/delivery-cashbook-reminder.js')?>" data-book="<?=htmlspecialchars(BASE_URL,ENT_QUOTES)?>/apps/delivery/cashbook.php" data-employee="<?=(int)current_user()['id']?>"></script>
<?php endif; endif; ?>
<?php require __DIR__.'/front-coverage-prompt.php'; ?>
</div>
<?php if (!empty($employeeSidebarUpgrade)): ?>
<?php include __DIR__ . '/ess-mobile-navigation.php'; ?>
<script defer src="<?= BASE_URL ?>/assets/js/ess-dashboard.js?v=<?= filemtime(BASE_PATH . '/assets/js/ess-dashboard.js') ?>"></script>
<?php endif; ?>
<?php include __DIR__.'/profile-menu.php'; ?>
<script defer src="<?=BASE_URL?>/assets/js/profile-menu.js?v=<?=filemtime(BASE_PATH.'/assets/js/profile-menu.js')?>"></script>
</body>
</html>
