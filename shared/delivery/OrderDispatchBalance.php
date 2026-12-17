<?php
declare(strict_types=1);
namespace Hambelela\Delivery;
require_once __DIR__.'/DeliveryPolicy.php';
require_once __DIR__.'/OrderCollectionPayment.php';

/** Order totals already include shipping. Allocate existing paid value to goods first. */
final class OrderDispatchBalance
{
    public static function read(\PDO $db,array $order,int $fee,int $receivedFee=0):array
    {
        $total=DeliveryPolicy::cents((string)$order['total_amount']);
        if($fee<0||$fee>$total||$receivedFee<0||$receivedFee>$fee)throw new \DomainException('Order shipping balance needs review.');
        $s=$db->prepare('SELECT * FROM order_payment_allocations WHERE order_id=?'.($db->inTransaction()?' FOR UPDATE':''));$s->execute([$order['id']]);$rows=$s->fetchAll(\PDO::FETCH_ASSOC);
        $paid=OrderCollectionPayment::paid($order,$rows,$total,true);
        $due=max(0,$total-$paid);$overpaid=max(0,$paid-$total);$feeDue=min($due,$fee-$receivedFee);
        return ['overpaid_cents'=>$overpaid,'payment_notice'=>$overpaid>0?'Recorded payment exceeds the edited order total by N$'.number_format($overpaid/100,2,'.',',').'. Nothing further to collect. Review the difference in Orders; no refund has been recorded by this delivery calculation.':'','total_cents'=>$total,'paid_cents'=>$paid,'product_cents'=>$total-$fee,'goods_due'=>$due-$feeDue,'fee_due'=>$feeDue,'collect_cents'=>$due,'payment_status'=>$due===0?'paid':($paid>0?'partial':'unpaid')];
    }
}
