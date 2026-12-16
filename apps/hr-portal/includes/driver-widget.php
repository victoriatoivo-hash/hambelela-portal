<?php
// This is rendered inside the authenticated mobile driver dashboard.
if (!defined('BASE_PATH') || current_role_key()!=='delivery_driver' || empty($_SESSION['user']['id'])) return;
?>
<div id="hr-notice-board" style="margin:12px 0;min-width:0" hidden></div>
<script defer data-driver="1"
        data-session="<?= hash('sha256', $_SESSION['user']['id'].'|'.($_SESSION['authenticated_at'] ?? '')) ?>"
        src="<?= htmlspecialchars(rtrim(BASE_URL,'/'),ENT_QUOTES) ?>/apps/hr-portal/includes/notice-board.js?v=<?= filemtime(__DIR__.'/notice-board.js') ?>"></script>
