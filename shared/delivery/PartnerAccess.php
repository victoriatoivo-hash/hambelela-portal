<?php
declare(strict_types=1);
namespace Hambelela\Delivery;

/** Additive partner permissions. No employee identity or employee permissions are changed. */
final class PartnerAccess
{
    private \PDO $db;
    public function __construct(\PDO $db){$this->db=$db;}
    public function install():void
    {
        if($this->db->inTransaction())throw new \LogicException('Partner schema installation requires an independent connection state.');
        try{
            $this->db->query('SELECT user_id FROM delivery_partner_access LIMIT 0');
            $this->db->query('SELECT user_id FROM delivery_partner_reset_tokens LIMIT 0');
            $this->db->query('SELECT user_id FROM delivery_partner_reporting LIMIT 0');
            $this->db->query('SELECT user_id FROM delivery_partner_temporary_passwords LIMIT 0');
            return;
        }catch(\PDOException $e){if($e->getCode()!=='42S02')throw $e;}
        $this->db->exec("CREATE TABLE IF NOT EXISTS delivery_partner_access (user_id BIGINT UNSIGNED PRIMARY KEY,role_key VARCHAR(30) NOT NULL DEFAULT 'partner_staff',can_create TINYINT NOT NULL DEFAULT 1,can_edit TINYINT NOT NULL DEFAULT 0,can_driver TINYINT NOT NULL DEFAULT 0,can_accounting TINYINT NOT NULL DEFAULT 0,last_login_at DATETIME NULL,updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
        $this->db->exec("CREATE TABLE IF NOT EXISTS delivery_partner_reset_tokens (user_id BIGINT UNSIGNED PRIMARY KEY,token_hash CHAR(64) NOT NULL UNIQUE,expires_at DATETIME NOT NULL,created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
        $this->db->exec("CREATE TABLE IF NOT EXISTS delivery_partner_reporting (user_id BIGINT UNSIGNED PRIMARY KEY,shared_delivery_read TINYINT NOT NULL DEFAULT 0,updated_by_employee_id INT NOT NULL,updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
        $this->db->exec("CREATE TABLE IF NOT EXISTS delivery_partner_temporary_passwords (user_id BIGINT UNSIGNED PRIMARY KEY,password_hash VARCHAR(255) NOT NULL,expires_at DATETIME NOT NULL,used_at DATETIME NULL,created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
    }
    public function identity(int $id,bool $lock=false):array
    {
        $s=$this->db->prepare("SELECT u.id,u.partner_id,u.display_name,u.email,u.active,u.session_version,p.active partner_active,COALESCE(a.role_key,'partner_staff') role,COALESCE(a.can_create,1) can_create,COALESCE(a.can_edit,0) can_edit,COALESCE(a.can_driver,0) can_driver,COALESCE(a.can_accounting,0) can_accounting,COALESCE(g.shared_delivery_read,0) can_shared_reporting FROM delivery_partner_users u JOIN delivery_partners p ON p.id=u.partner_id LEFT JOIN delivery_partner_access a ON a.user_id=u.id LEFT JOIN delivery_partner_reporting g ON g.user_id=u.id WHERE u.id=?".($lock?' FOR UPDATE':''));$s->execute([$id]);$r=$s->fetch(\PDO::FETCH_ASSOC);
        if(!$r||!(int)$r['active']||!(int)$r['partner_active'])throw new \DomainException('Partner account unavailable.');
        $t=$this->db->prepare('SELECT expires_at FROM delivery_partner_temporary_passwords WHERE user_id=?');$t->execute([$id]);$expiry=$t->fetchColumn();$r['must_change_password']=$expiry!==false;$r['temporary_expires_at']=$expiry?:null;
        $r['kind']='partner';$r['id']=(int)$r['id'];$r['partner_id']=(int)$r['partner_id'];$r['active']=true;
        return $r;
    }
    public static function can(array $a,string $permission):bool
    {
        if(!empty($a['must_change_password']))return false;
        if(($a['kind']??'')!=='partner'||empty($a['active'])||empty($a['id'])||empty($a['partner_id']))return false;
        if(!in_array($a['role']??'',['partner_staff','partner_admin'],true))return false;
        if(in_array($permission,['driver','accounting','shared_reporting'],true)&&$a['role']!=='partner_admin')return false;
        return in_array($permission,['create','edit','driver','accounting','shared_reporting'],true)&&!empty($a['can_'.$permission]);
    }
    public static function scope(array $a,string $alias='j'):array
    {
        if(($a['kind']??'')!=='partner'||empty($a['active'])||empty($a['partner_id'])||empty($a['id']))throw new \DomainException('Partner access required.');
        if(!empty($a['must_change_password']))throw new \DomainException('Set your own password before opening deliveries.');
        if(!in_array($alias,['j',''],true))throw new \LogicException('Invalid scope alias.');$p=$alias===''?'':$alias.'.';
        $sql=$p."source='partner' AND ".$p.'partner_id=?';$args=[(int)$a['partner_id']];
        if(($a['role']??'partner_staff')!=='partner_admin'){$sql.=' AND '.$p.'partner_user_id=?';$args[]=(int)$a['id'];}
        return [$sql,$args];
    }
    public function owner(array $a):void
    {
        if(($a['kind']??'')!=='employee'||($a['role']??'')!=='owner_admin'||empty($a['active']))throw new \DomainException('Owner access required.');
        $s=$this->db->prepare("SELECT e.id FROM ops_employees e JOIN ops_roles r ON r.id=e.role_id WHERE e.id=? AND e.status='active' AND r.role_key='owner_admin'".($this->db->inTransaction()?' FOR UPDATE':''));$s->execute([$a['id']]);if(!$s->fetchColumn())throw new \DomainException('Owner access changed.');
    }
    public function accounts(array $owner):array
    {
        $this->owner($owner);
        return $this->db->query("SELECT u.id,u.partner_id,u.display_name,u.email,u.active,p.name partner_name,COALESCE(a.role_key,'partner_staff') role_key,COALESCE(a.can_create,1) can_create,COALESCE(a.can_edit,0) can_edit,COALESCE(a.can_driver,0) can_driver,COALESCE(a.can_accounting,0) can_accounting,COALESCE(g.shared_delivery_read,0) can_shared_reporting,a.last_login_at FROM delivery_partner_users u JOIN delivery_partners p ON p.id=u.partner_id LEFT JOIN delivery_partner_access a ON a.user_id=u.id LEFT JOIN delivery_partner_reporting g ON g.user_id=u.id WHERE LOWER(p.code)='tedlaser' OR LOWER(TRIM(p.name)) IN ('tedlaser','tedlaser and engraving') ORDER BY u.id")->fetchAll(\PDO::FETCH_ASSOC);
    }
    public function manage(array $owner,array $b):array
    {
        $this->owner($owner);$action=(string)($b['action']??'');$id=(int)($b['id']??0);$token=null;$temporary=null;
        if(!in_array($action,['create','permissions','activate','deactivate','reset','revoke','temporary'],true))throw new \DomainException('Unsupported account action.');
        $role=(string)($b['role']??'partner_staff');if(!in_array($role,['partner_admin','partner_staff'],true))throw new \DomainException('Choose Administrator or Staff.');
        $this->db->beginTransaction();
        try{
            $this->owner($owner);
            if($action==='create'){
                $name=trim((string)($b['name']??''));$email=strtolower(trim((string)($b['email']??'')));
                if($name===''||strlen($name)>190||strlen($email)>190||!filter_var($email,FILTER_VALIDATE_EMAIL))throw new \DomainException('Enter a valid name and email.');
                $p=$this->db->query("SELECT id FROM delivery_partners WHERE active=1 AND (LOWER(code)='tedlaser' OR LOWER(TRIM(name)) IN ('tedlaser','tedlaser and engraving')) FOR UPDATE")->fetchAll(\PDO::FETCH_COLUMN);
                if(count($p)!==1)throw new \DomainException('Exactly one active Tedlaser company must be configured.');
                $s=$this->db->prepare('SELECT id FROM delivery_partner_users WHERE email=? FOR UPDATE');$s->execute([$email]);if($s->fetchColumn())throw new \DomainException('This email already has an account. Use the existing account controls.');
                $s=$this->db->prepare('INSERT INTO delivery_partner_users(partner_id,display_name,email,password_hash,active) VALUES(?,?,?,?,1)');$s->execute([$p[0],$name,$email,password_hash(bin2hex(random_bytes(32)),PASSWORD_DEFAULT)]);$id=(int)$this->db->lastInsertId();
            }else{
                $s=$this->db->prepare("SELECT u.id FROM delivery_partner_users u JOIN delivery_partners p ON p.id=u.partner_id WHERE u.id=? AND (LOWER(p.code)='tedlaser' OR LOWER(TRIM(p.name)) IN ('tedlaser','tedlaser and engraving')) FOR UPDATE");$s->execute([$id]);if(!$s->fetchColumn())throw new \DomainException('Tedlaser account unavailable.');
            }
            if($action==='permissions'&&array_key_exists('name',$b)){
                $name=trim((string)$b['name']);
                if($name===''||strlen($name)>190)throw new \DomainException('Enter a valid account name.');
                $this->db->prepare('UPDATE delivery_partner_users SET display_name=? WHERE id=?')->execute([$name,$id]);
            }
            if(in_array($action,['create','permissions'],true)){
                $admin=$role==='partner_admin';
                $this->db->prepare('INSERT INTO delivery_partner_access(user_id,role_key,can_create,can_edit,can_driver,can_accounting) VALUES(?,?,?,?,?,?) ON DUPLICATE KEY UPDATE role_key=VALUES(role_key),can_create=VALUES(can_create),can_edit=VALUES(can_edit),can_driver=VALUES(can_driver),can_accounting=VALUES(can_accounting),updated_at=UTC_TIMESTAMP()')->execute([$id,$role,(int)!empty($b['can_create']),(int)!empty($b['can_edit']),(int)($admin&&!empty($b['can_driver'])),(int)($admin&&!empty($b['can_accounting']))]);
            }
            if(in_array($action,['create','permissions'],true)){
                $shared=(int)($role==='partner_admin'&&!empty($b['can_shared_reporting']));
                $this->db->prepare('INSERT INTO delivery_partner_reporting(user_id,shared_delivery_read,updated_by_employee_id) VALUES(?,?,?) ON DUPLICATE KEY UPDATE shared_delivery_read=VALUES(shared_delivery_read),updated_by_employee_id=VALUES(updated_by_employee_id),updated_at=UTC_TIMESTAMP()')->execute([$id,$shared,$owner['id']]);
            }
            if($action==='activate'||$action==='deactivate')$this->db->prepare('UPDATE delivery_partner_users SET active=? WHERE id=?')->execute([(int)($action==='activate'),$id]);
            // All management changes invalidate current sessions, including reset issuance.
            $this->db->prepare('UPDATE delivery_partner_users SET session_version=session_version+1 WHERE id=?')->execute([$id]);
            $this->db->prepare('DELETE FROM delivery_partner_reset_tokens WHERE user_id=?')->execute([$id]);
            if($action==='temporary'||($action==='create'&&($b['credential_mode']??'')==='temporary')){
                $temporary=$this->storeTemporary($id);
            }elseif($action==='create'||$action==='reset'){
                $v=$this->db->prepare('SELECT session_version FROM delivery_partner_users WHERE id=?');$v->execute([$id]);$issuedVersion=(int)$v->fetchColumn();
                $token=bin2hex(random_bytes(32));$this->db->prepare('INSERT INTO delivery_partner_reset_tokens(user_id,token_hash,expires_at) VALUES(?,?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 60 MINUTE))')->execute([$id,hash('sha256',hash('sha256',$token).':'.$issuedVersion)]);
            }
            $this->db->prepare('INSERT INTO ops_security_events(event_type,employee_id,metadata_json) VALUES(?,?,?)')->execute(['delivery_partner_'.$action,$owner['id'],json_encode(['partner_user_id'=>$id,'sessions_revoked'=>true,'shared_delivery_read'=>isset($shared)?(bool)$shared:null],JSON_THROW_ON_ERROR)]);
            $this->db->commit();return ['id'=>$id,'token'=>$token,'temporary_password'=>$temporary];
        }catch(\Throwable $e){if($this->db->inTransaction())$this->db->rollBack();throw $e;}
    }
    private function storeTemporary(int $id):string
    {
        $temporary=bin2hex(random_bytes(12));
        $this->db->prepare('INSERT INTO delivery_partner_temporary_passwords(user_id,password_hash,expires_at) VALUES(?,?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 24 HOUR)) ON DUPLICATE KEY UPDATE password_hash=VALUES(password_hash),expires_at=VALUES(expires_at),used_at=NULL,created_at=UTC_TIMESTAMP()')->execute([$id,password_hash($temporary,PASSWORD_DEFAULT)]);
        $this->db->prepare('UPDATE delivery_partner_users SET failed_attempts=0,locked_until=NULL WHERE id=?')->execute([$id]);
        return $temporary;
    }
    /** Bind the exact existing pair once; never follow an alias to a replacement account. */
    private function adminPasswordGrant():array
    {
        $read='SELECT issuer,target,company FROM delivery_tedlaser_password_grant WHERE slot=1';
        try{$s=$this->db->query($read);}catch(\PDOException $e){
            if($e->getCode()!=='42S02'||$this->db->inTransaction())throw $e;
            $this->db->exec("CREATE TABLE IF NOT EXISTS delivery_tedlaser_password_grant (slot TINYINT UNSIGNED NOT NULL PRIMARY KEY,issuer BIGINT UNSIGNED NOT NULL,target BIGINT UNSIGNED NOT NULL,company BIGINT UNSIGNED NOT NULL) ENGINE=InnoDB AS SELECT 1 AS slot,MIN(i.id) AS issuer,MIN(t.id) AS target,MIN(p.id) AS company FROM delivery_partners p JOIN delivery_partner_users i ON i.partner_id=p.id AND i.active=1 AND i.display_name='Toivo' JOIN delivery_partner_access a ON a.user_id=i.id AND a.role_key='partner_admin' JOIN delivery_partner_users t ON t.partner_id=p.id AND t.active=1 AND t.display_name='Tedlaser Operations' LEFT JOIN delivery_partner_access b ON b.user_id=t.id WHERE p.active=1 AND (LOWER(p.code)='tedlaser' OR LOWER(TRIM(p.name)) IN ('tedlaser','tedlaser and engraving')) AND COALESCE(b.role_key,'partner_staff')='partner_staff' HAVING COUNT(*)=1");
            $s=$this->db->query($read);
        }
        return $s->fetch(\PDO::FETCH_ASSOC)?:[];
    }
    private function delegatedTarget(array $actor,bool $lock=false):int
    {
        if(($actor['kind']??'')!=='partner'||($actor['role']??'')!=='partner_admin'||empty($actor['active'])||!empty($actor['must_change_password'])||empty($actor['id']))throw new \DomainException('Toivo sign-in required.');
        $grant=$this->adminPasswordGrant();
        if((int)($grant['issuer']??0)!==(int)$actor['id']||(int)$grant['company']!==(int)($actor['partner_id']??0))throw new \DomainException('Toivo sign-in required.');
        $from=$this->identity((int)$grant['issuer'],$lock);$to=$this->identity((int)$grant['target'],$lock);
        if($from['role']!=='partner_admin'||$from['must_change_password']||(int)$from['session_version']!==(int)($actor['session_version']??-1)||$to['role']!=='partner_staff'||$from['partner_id']!==$to['partner_id']||$from['partner_id']!==(int)$grant['company']||(int)$this->pinProfile('toivo')['id']!==$from['id']||(int)$this->pinProfile('admin')['id']!==$to['id'])throw new \DomainException('Tedlaser Admin password management is unavailable.');
        return $to['id'];
    }
    public function canIssueAdminPassword(array $actor):bool
    {
        try{$this->delegatedTarget($actor);return true;}catch(\DomainException $e){return false;}
    }
    /** The caller cannot supply a target, role or company. Re-authenticate before issuing. */
    public function issueAdminPassword(array $actor,string $credential,string $ip):string
    {
        $this->delegatedTarget($actor);
        $from=$this->identity((int)$actor['id']);
        $auth=new PartnerAuth($this->db);$confirmed=$auth->authenticate($from['email'],$credential,$ip);
        $verified=$auth->actor($confirmed);
        if($from['id']!==$verified['id']||(int)$actor['session_version']!==(int)$verified['session_version'])throw new \DomainException('Please sign in again.');
        $this->db->beginTransaction();
        try{
            $id=$this->delegatedTarget($verified,true);
            $this->db->prepare('UPDATE delivery_partner_users SET session_version=session_version+1 WHERE id=?')->execute([$id]);
            $this->db->prepare('DELETE FROM delivery_partner_reset_tokens WHERE user_id=?')->execute([$id]);
            $secret=$this->storeTemporary($id);
            $this->db->prepare('INSERT INTO ops_security_events(event_type,employee_id,metadata_json) VALUES(?,NULL,?)')->execute(['tedlaser_admin_temporary_password',json_encode(['issuer_partner_user_id'=>$verified['id'],'target_partner_user_id'=>$id,'partner_id'=>$verified['partner_id']],JSON_THROW_ON_ERROR)]);
            $this->db->commit();return $secret;
        }catch(\Throwable $e){if($this->db->inTransaction())$this->db->rollBack();throw $e;}
    }
    /** Public aliases are labels only. Resolve exactly one active, correctly scoped identity. */
    public function pinProfile(string $alias):array
    {
        $profiles=['toivo'=>['Toivo','partner_admin'],'admin'=>['Tedlaser Operations','partner_staff']];
        if(!isset($profiles[$alias]))throw new \DomainException('Select a Tedlaser profile.');
        $s=$this->db->prepare("SELECT u.id,u.email FROM delivery_partner_users u JOIN delivery_partners p ON p.id=u.partner_id LEFT JOIN delivery_partner_access a ON a.user_id=u.id WHERE u.active=1 AND p.active=1 AND (LOWER(p.code)='tedlaser' OR LOWER(TRIM(p.name)) IN ('tedlaser','tedlaser and engraving')) AND u.display_name=? AND COALESCE(a.role_key,'partner_staff')=? LIMIT 2");
        $s->execute($profiles[$alias]);$rows=$s->fetchAll(\PDO::FETCH_ASSOC);
        if(count($rows)!==1)throw new \DomainException('Profile unavailable. Contact the Hambelela Owner.');
        return $rows[0];
    }
    public function isCashbookViewer(array $actor):bool
    {
        if(($actor['kind']??'')!=='partner'||empty($actor['active'])||!empty($actor['must_change_password'])||($actor['role']??'')!=='partner_admin')return false;
        try{return (int)$this->pinProfile('toivo')['id']===(int)$actor['id'];}
        catch(\DomainException $e){return false;}
    }
    public static function validatePin(string $pin):void
    {
        if(!preg_match('/^[0-9]{8,12}$/D',$pin)||preg_match('/^(.)\1+$/D',$pin)||strpos('012345678901234567890',$pin)!==false||strpos('98765432109876543210',$pin)!==false)throw new \DomainException('Choose 8–12 digits, not repeated or consecutive digits.');
    }
    public function password(string $new,string $token,?array $actor=null,string $current='',string $pinProfile=''):void
    {
        if($pinProfile!==''){if(!$actor||$token!=='')throw new \DomainException('Sign in before setting a PIN.');self::validatePin($new);}
        elseif(strlen($new)<16||strlen($new)>72||trim($new)==='')throw new \DomainException('Use a password of 16–72 bytes.');
        $this->db->beginTransaction();
        try{
            if($actor){
                $fresh=$this->identity((int)$actor['id'],true);
                if($pinProfile!==''&&(int)$this->pinProfile($pinProfile)['id']!==$fresh['id'])throw new \DomainException('Profile changed. Sign in again.');
                if((int)$fresh['session_version']!==(int)($actor['session_version']??0))throw new \DomainException('Please sign in again.');$id=$fresh['id'];
                $s=$this->db->prepare('SELECT password_hash,failed_attempts,locked_until FROM delivery_partner_users WHERE id=? FOR UPDATE');$s->execute([$id]);$credentials=$s->fetch(\PDO::FETCH_ASSOC);
                $t=$this->db->prepare('SELECT password_hash,expires_at FROM delivery_partner_temporary_passwords WHERE user_id=? FOR UPDATE');$t->execute([$id]);$temporaryRow=$t->fetch(\PDO::FETCH_ASSOC);
                if($temporaryRow){if(strtotime($temporaryRow['expires_at'].' UTC')<=time())throw new \DomainException('Temporary password expired. Ask the Owner for a new one.');$credentials['password_hash']=$temporaryRow['password_hash'];}
                if($credentials['locked_until']&&strtotime($credentials['locked_until'].' UTC')>time())throw new \DomainException('Too many attempts. Try again in 15 minutes.');
                if(!password_verify($current,(string)$credentials['password_hash'])){
                    $attempts=$credentials['locked_until']?1:(int)$credentials['failed_attempts']+1;
                    $this->db->prepare('UPDATE delivery_partner_users SET failed_attempts=?,locked_until=CASE WHEN ?>=5 THEN DATE_ADD(UTC_TIMESTAMP(),INTERVAL 15 MINUTE) ELSE NULL END WHERE id=?')->execute([$attempts,$attempts,$id]);
                    $this->db->commit();throw new \DomainException('Current password is incorrect.');
                }
            }else{
                if(!preg_match('/^[a-f0-9]{64}$/D',$token))throw new \DomainException('Setup link is invalid or expired.');
                $s=$this->db->prepare("SELECT t.user_id FROM delivery_partner_reset_tokens t JOIN delivery_partner_users u ON u.id=t.user_id WHERE t.token_hash=SHA2(CONCAT(?,':',u.session_version),256) AND t.expires_at>UTC_TIMESTAMP()");$s->execute([hash('sha256',$token)]);$id=(int)$s->fetchColumn();if(!$id)throw new \DomainException('Setup link is invalid or expired.');
                $fresh=$this->identity($id,true);
                $s=$this->db->prepare('SELECT user_id FROM delivery_partner_reset_tokens WHERE user_id=? AND token_hash=? AND expires_at>UTC_TIMESTAMP() FOR UPDATE');$s->execute([$id,hash('sha256',hash('sha256',$token).':'.$fresh['session_version'])]);if(!$s->fetchColumn())throw new \DomainException('Setup link is invalid or expired.');
            }
            if(isset($credentials)&&password_verify($new,$credentials['password_hash']))throw new \DomainException('Choose a new password different from your current or temporary password.');
            $this->db->prepare('DELETE FROM delivery_partner_temporary_passwords WHERE user_id=?')->execute([$id]);
            $this->db->prepare('UPDATE delivery_partner_users SET password_hash=?,session_version=session_version+1,failed_attempts=0,locked_until=NULL WHERE id=?')->execute([password_hash($new,PASSWORD_DEFAULT),$id]);
            $this->db->prepare('DELETE FROM delivery_partner_reset_tokens WHERE user_id=?')->execute([$id]);$this->db->commit();
        }catch(\Throwable $e){if($this->db->inTransaction())$this->db->rollBack();throw $e;}
    }
}
