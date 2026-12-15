<?php
declare(strict_types=1);

/**
 * Serialize confirmations on the order, including overlapping single and bulk
 * saves. The notification and payment commit together. A failed save cannot
 * announce a payment, and reversing it retires any outstanding popup.
 */
function ops_write_courier_payments(array $ids, callable $write)
{
    $pdo = db();
    $ids = array_values(array_unique(array_map('intval', $ids)));
    if (!$ids) return $write();
    $slots = implode(',', array_fill(0, count($ids), '?'));
    $ownTransaction = !$pdo->inTransaction();
    if ($ownTransaction) $pdo->beginTransaction();
    try {
        $snapshot = $pdo->prepare("SELECT id, order_number, customer_name, status, payment_status, portal_paid_confirmed,
                portal_paid_source, portal_paid_decided_by_employee_id, order_type, fulfilment_mode
            FROM ops_orders WHERE id IN ($slots) ORDER BY id FOR UPDATE");
        $snapshot->execute($ids);
        $before = [];
        foreach ($snapshot->fetchAll(PDO::FETCH_ASSOC) as $row) {
            $before[$row['id']] = (int)$row['portal_paid_confirmed'] === 1 ? 'paid' : 'unpaid';
        }
        $result = $write();
        $snapshot->execute($ids);
        foreach ($snapshot->fetchAll(PDO::FETCH_ASSOC) as $row) {
            $paid = ops_portal_paid_status($row);
            if (($before[$row['id']] ?? null) === $paid) continue;
            if ($paid !== 'paid') {
                $pdo->prepare("UPDATE notification_recipients nr JOIN notifications n ON n.id=nr.notification_id
                    SET nr.cleared_at=NOW() WHERE n.related_type='courier_order_paid' AND n.related_id=?
                    AND nr.cleared_at IS NULL")->execute([$row['id']]);
                continue;
            }
            if ((int)$row['portal_paid_confirmed'] !== 1 || $row['portal_paid_source'] === 'auto_walk_in'
                || in_array($row['status'], ['cancelled','canceled','refunded','failed'], true)
                || ops_resolve_order_fulfilment($row)['mode'] !== 'courier') continue;

            // Use the existing inbox tables directly. The general notification
            // initializer runs MySQL DDL, which would commit an import mid-save.
            $ref = ltrim((string) $row['order_number'], '#');
            $customer = trim((string) $row['customer_name']);
            $message = 'Order #'.$ref.($customer !== '' ? ' · '.$customer : '').' has been marked paid. Check the courier order for dispatch.';
            $pdo->prepare("INSERT INTO notifications
                (title, message, module, related_type, related_id, priority, action_link, created_by)
                VALUES ('Courier order paid', ?, 'packing', 'courier_order_paid', ?, 'high', ?, ?)")
                ->execute([$message, $row['id'], BASE_URL.'/apps/operations/orders-board.php?courier_order='.rawurlencode($ref), $row['portal_paid_decided_by_employee_id']]);
            $pdo->prepare("INSERT INTO notification_recipients (notification_id, employee_id)
                SELECT ?, e.id FROM ops_employees e JOIN ops_roles r ON r.id=e.role_id
                WHERE e.status='active' AND r.role_key IN ('packer','packer_production_staff')")
                ->execute([(int) $pdo->lastInsertId()]);
        }
        if ($ownTransaction) $pdo->commit();
        return $result;
    } catch (Throwable $error) {
        if ($ownTransaction && $pdo->inTransaction()) $pdo->rollBack();
        throw $error;
    }
}
