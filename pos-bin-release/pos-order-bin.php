<?php
declare(strict_types=1);
// POS-only, recoverable Live Orders removal. No permanent delete or payment change.
require_once __DIR__.'/config.php';
require_once __DIR__.'/shared/database.php';
require_once __DIR__.'/shared/pos-identity.php';
header('Content-Type: application/json');
header('Cache-Control: no-store');
try {
    if ($_SERVER['REQUEST_METHOD'] !== 'POST') { http_response_code(405); exit; }
    $p = json_decode((string)file_get_contents('php://input', false, null, 0, 4097), true);
    if (!is_array($p)) throw new DomainException('Invalid request.');
    $db = db();
    $actor = pos_identity_session($db, (string)($p['token'] ?? ''), time());
    $employee = pos_identity_employee($db, (int)$actor['employee_id']);
    if (!$employee) throw new RuntimeException('Employee access unavailable.');
    // All active, authenticated POS employees are allowed; caller-supplied names are ignored.
    $employeeId = (int)$actor['employee_id'];
    $name = trim((string)($employee['full_name'] ?? $employee['name'] ?? ''));
    $name = $name !== '' ? $name : 'Employee #'.$employeeId;
    $op = $p['operation'] ?? '';
    $db->query('SELECT id,woo_order_id,deleted_at,deleted_by,delete_reason,updated_at FROM ops_orders LIMIT 0');
    $db->query('SELECT employee_id,action,entity_type,entity_id,metadata,ip_address FROM ops_activity_logs LIMIT 0');
    if ($op === 'probe') { echo json_encode(['ok'=>true,'capability'=>'pos_order_bin_v1']); exit; }
    $id = filter_var($p['order_id'] ?? null, FILTER_VALIDATE_INT, ['options'=>['min_range'=>1]]);
    $tag = (string)($p['tag'] ?? '');
    if (!$id || !in_array($op, ['prepare','rollback'], true) || !preg_match('/^[a-f0-9]{32}$/D', $tag))
        throw new DomainException('Invalid Bin request.');
    $marker = 'POS Bin '.$tag;
    $db->beginTransaction();
    $q = $db->prepare('SELECT id,deleted_at,delete_reason FROM ops_orders WHERE woo_order_id=? FOR UPDATE');
    $q->execute([$id]);
    $rows = $q->fetchAll(PDO::FETCH_ASSOC);
    if (!$rows) throw new DomainException('This order has not reached Live Orders yet. Sync Live Orders, then retry Delete.');
    $changed = [];
    foreach ($rows as $row) {
        if ($op === 'prepare' && !$row['deleted_at']) {
            $db->prepare('UPDATE ops_orders SET deleted_at=NOW(),deleted_by=?,delete_reason=?,updated_at=NOW() WHERE id=? AND deleted_at IS NULL')
                ->execute([$employeeId, $marker, $row['id']]);
        } elseif ($op === 'rollback' && $row['deleted_at'] && $row['delete_reason'] === $marker) {
            $db->prepare('UPDATE ops_orders SET deleted_at=NULL,deleted_by=NULL,delete_reason=NULL,updated_at=NOW() WHERE id=? AND delete_reason=?')
                ->execute([$row['id'], $marker]);
        } else { continue; }
        $changed[] = (int)$row['id'];
        $db->prepare('INSERT INTO ops_activity_logs (employee_id,action,entity_type,entity_id,metadata,ip_address) VALUES (?,?,?,?,?,?)')
            ->execute([$employeeId, $op === 'prepare' ? 'order_moved_to_trash' : 'pos_order_trash_rolled_back', 'order', $row['id'],
                json_encode(['source'=>'POS','woo_order_id'=>$id,'changed_by'=>$name,'operation_id'=>$tag,'recoverable'=>true]), $_SERVER['REMOTE_ADDR'] ?? null]);
    }
    $db->commit();
    echo json_encode(['ok'=>true,'order_id'=>$id,'operation'=>$op,'changed_ids'=>$changed]);
} catch (Throwable $e) {
    if (isset($db) && $db->inTransaction()) $db->rollBack();
    http_response_code($e instanceof DomainException ? 409 : 403);
    echo json_encode(['ok'=>false,'message'=>$e instanceof DomainException ? $e->getMessage() : 'Could not verify the employee or prepare the Live Orders Bin. No website deletion was requested.']);
}
