<?php
declare(strict_types=1);
require __DIR__.'/bootstrap.php';
try {
    if(empty($_SESSION['partner']))throw new DomainException();
    $cashbookPartner=$partnerAuth->actor($_SESSION['partner']);
    $access=new \Hambelela\Delivery\PartnerAccess(db());
    if(!$access->isCashbookViewer($cashbookPartner))throw new DomainException();
}catch(Throwable $e){http_response_code(403);exit('Delivery cashbook access denied.');}
require dirname(__DIR__).'/cashbook.php';
