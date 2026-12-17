<?php
declare(strict_types=1);
namespace Hambelela\Delivery;
require_once __DIR__.'/DeliveryPolicy.php';
require_once __DIR__.'/DeliveryCustody.php';
require_once __DIR__.'/DeliveryIssueState.php';

/** Re-approve the financial snapshot of a shop delivery before custody changes.
 * The original arrangement, driver acceptance and all payments remain immutable.
 */
final class OrderDispatchReview
{
    public static function snapshot(\PDO $db,int $id):array
    {
        $s=$db->prepare("SELECT metadata_json FROM delivery_events WHERE delivery_id=?
            AND event_type IN ('arranged','order_total_reviewed') ORDER BY id DESC LIMIT 1");
        $s->execute([$id]);
        $json=$s->fetchColumn();
        return $json===false||$json===null?[]:json_decode($json,true,512,JSON_THROW_ON_ERROR);
    }

    public static function authorize(array $actor,array $job):void
    {
        if(($job['source']??'')!=='hambelela'||!DeliveryPolicy::canView($actor,$job)
            ||!DeliveryPolicy::can($actor,'delivery_arrange')||!DeliveryPolicy::can($actor,'delivery_reconcile'))
            throw new \DomainException('Ask Front Desk or an administrator to review the changed order total.');
    }

    public static function items(\PDO $db,int $id):array
    {
        $s=$db->prepare('SELECT id,product_name,quantity FROM ops_order_items WHERE order_id=? ORDER BY id'.($db->inTransaction()?' FOR UPDATE':''));
        $s->execute([$id]);
        return $s->fetchAll(\PDO::FETCH_ASSOC);
    }

    /** Bind the review to the amounts, contents and assignment actually shown. */
    public static function preview(\PDO $db,array $actor,array $job,array $order,array $items,array $balance):?array
    {
        if($job['source']!=='hambelela'||$job['status']!=='ready')return null;
        $meta=self::snapshot($db,(int)$job['id']);
        $dispatch=$meta['order_dispatch']??[];
        if(!isset($dispatch['total_cents']))return null;
        $previous=(int)$dispatch['total_cents'];
        if($previous===DeliveryPolicy::cents((string)$order['total_amount']))return null;
        self::authorize($actor,$job);
        if((int)$job['order_id']!==(int)$order['id']||!empty($job['additional_delivery'])
            ||($dispatch['payment_policy']??'')!=='portal_cash_confirmation'
            ||($dispatch['allocation_policy']??'')!=='goods_first'
            ||(int)($meta['shipping_verification']['woo_order_id']??0)!==(int)($order['woo_order_id']??0)
            ||(int)($dispatch['fee_snapshot_cents']??-1)!==(int)$job['fee_cents']
            ||(int)$job['fee_order_component_cents']!==(int)$job['fee_cents'])
            throw new \DomainException('This delivery needs a manual review of the linked order and shipping fee.');
        if(!empty($order['archived_at'])||!empty($order['deleted_at'])
            ||in_array(strtolower((string)($order['status']??'')),['cancelled','canceled','refunded','failed','trash','deleted','dispatched','out_for_delivery','delivered'],true)
            ||in_array(strtolower((string)($order['payment_status']??'')),['refunded','reversed'],true))
            throw new \DomainException('This order is no longer eligible for an updated delivery. Check its status in Orders.');
        $custody=DeliveryCustody::read($db,$job);
        if($custody['handover']||$custody['collection']||!empty($job['started_at'])||!empty($job['delivered_at']))
            throw new \DomainException('Handover has already started. Check this order with dispatch before collecting payment.');
        DeliveryIssueState::assertClear($db,(int)$job['id']);
        $s=$db->prepare('SELECT id FROM delivery_receipts WHERE delivery_id=? LIMIT 1'.($db->inTransaction()?' FOR UPDATE':''));
        $s->execute([$job['id']]);
        if($s->fetchColumn()||($order['payment_source']??'')==='delivery'||(float)($order['refund_total']??0)!=0)
            throw new \DomainException('A receipt or refund needs review in Orders before the total can change.');
        if(!$items)throw new \DomainException('Check the order items before confirming the revised total.');
        if(!isset($balance['collect_cents'])||!empty($balance['overpaid_cents']))
            throw new \DomainException('Check the recorded payment in Orders before confirming the revised total.');
        $review=['previous_total_cents'=>$previous,'total_cents'=>$balance['total_cents'],'paid_cents'=>$balance['paid_cents'],
            'collect_cents'=>$balance['collect_cents'],'fee_cents'=>(int)$job['fee_cents']];
        $review['verification']=hash('sha256',json_encode([$job['id'],$job['version'],$job['driver_employee_id'],
            WooShippingSource::fingerprint($order),$order['payment_method']??null,$order['portal_paid_confirmed']??null,
            $items,$review],JSON_THROW_ON_ERROR));
        return $review;
    }

    /** Called only inside DeliveryService's locked, idempotent event transaction. */
    public static function apply(\PDO $db,array $actor,array $job,string $verification,array $evidence):array
    {
        if(!$db->inTransaction())throw new \LogicException('Review requires the delivery lock.');
        $id=(int)$job['id'];
        $orderId=(int)$job['order_id'];
        $s=$db->prepare('SELECT * FROM ops_orders WHERE id=? AND deleted_at IS NULL AND archived_at IS NULL FOR UPDATE');
        $s->execute([$orderId]);
        $order=$s->fetch(\PDO::FETCH_ASSOC);
        if(!$order)throw new \DomainException('Order unavailable.');
        $items=self::items($db,$orderId);
        // Rebuild only the generated contents and payment lines, retaining staff instructions.
        $notes=preg_replace('/\AContents: [^\r\n]*\RPayment: [^\r\n]*(?:\R|\z)/u','',(string)$job['notes'],1);
        $quote=PortalOrderRepository::resolve($db,$orderId,['source_order'=>true,'preview'=>true,
            'board_terms'=>'cod','notes'=>$notes],$evidence);
        if(!$quote)throw new \DomainException('Order unavailable.');
        if($quote['fee_cents']!==(int)$job['fee_cents'])
            throw new \DomainException('The delivery fee also changed. Review the shipping charge in Orders before handover.');
        $review=self::preview($db,$actor,$job,$order,$items,$quote);
        if(!$review||!hash_equals($review['verification'],$verification))
            throw new \DomainException('The order or delivery changed again. Check the latest items and amounts before confirming.');
        $db->prepare('UPDATE delivery_jobs SET order_due_snapshot_cents=?,fee_payer=?,prepaid_reference=?,
            notes=?,version=version+1,updated_at=UTC_TIMESTAMP() WHERE id=?')
            ->execute([$quote['goods_due'],$quote['fee_payer'],$quote['prepaid_reference'],$quote['notes'],$id]);
        $prior=self::snapshot($db,$id);
        return ['id'=>$id,'previous_total_cents'=>$review['previous_total_cents'],
            'reason'=>sprintf('Order total changed from N$ %.2f to N$ %.2f. Collect N$ %.2f.',
                $review['previous_total_cents']/100,$quote['total_cents']/100,$quote['collect_cents']/100),
            'order_dispatch'=>array_replace($prior['order_dispatch'],['total_cents'=>$quote['total_cents'],'paid_cents'=>$quote['paid_cents']]),
            'expected_cents'=>$quote['collect_cents'],'payment_arrangement'=>$quote['collect_cents']===0?'verified':'cod',
            'shipping_verification'=>array_intersect_key($evidence,array_flip(['woo_order_id','source','order_total_cents',
                'shipping_cents','shipping_tax_cents','included_cents','source_modified_gmt','verified_at']))];
    }
}
