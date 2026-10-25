<?php
declare(strict_types=1);
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: strict-origin-when-cross-origin');
function text_length(string $value):int{return function_exists('mb_strlen')?mb_strlen($value):preg_match_all('/./us',$value);}
function response(int $status,string $message,bool $ok=false):never{http_response_code($status);echo json_encode(['ok'=>$ok,'message'=>$message],JSON_UNESCAPED_UNICODE);exit;}
if (($_SERVER['REQUEST_METHOD']??'')!=='POST'){header('Allow: POST');response(405,'Método no permitido.');}
if ((int)($_SERVER['CONTENT_LENGTH']??0)>16000)response(413,'El mensaje excede el tamaño permitido.');
if (session_status()!==PHP_SESSION_ACTIVE){
 session_name('elemente_contact');
 session_set_cookie_params(['lifetime'=>0,'path'=>'/','secure'=>!empty($_SERVER['HTTPS'])&&$_SERVER['HTTPS']!=='off','httponly'=>true,'samesite'=>'Strict']);
 session_start();
}
$provided=(string)($_POST['csrf_token']??'');
if (empty($_SESSION['csrf_token']) || !hash_equals((string)$_SESSION['csrf_token'],$provided))response(403,'Actualiza la página e inténtalo nuevamente.');
if (!empty($_POST['website']))response(400,'Solicitud no válida.');
if ((string)($_POST['consent']??'')!=='1')response(422,'Debes aceptar el aviso de privacidad.');
$raw=[];
foreach (['name','company','email','service','message'] as $key){
 if (isset($_POST[$key]) && !is_string($_POST[$key]))response(422,'Hay datos inválidos.');
 $raw[$key]=trim((string)($_POST[$key]??''));
 if(preg_match('/[\x00-\x08\x0B\x0C\x0E-\x1F]/',$raw[$key]))response(422,'Hay caracteres no permitidos.');
}
$name=$raw['name'];$company=$raw['company'];$email=$raw['email'];$service=$raw['service'];$message=$raw['message'];
if (text_length($name)<2 || text_length($name)>120 || text_length($company)>120)response(422,'Revisa el nombre o la empresa.');
if (strlen($email)>190 || !filter_var($email,FILTER_VALIDATE_EMAIL) || preg_match('/[\r\n]/',$email))response(422,'Introduce un correo electrónico válido.');
if (text_length($message)<15 || text_length($message)>5000)response(422,'El mensaje debe tener entre 15 y 5000 caracteres.');
$services=['','consultoria-estrategica','branding-identidad','diseno-comunicacion','packaging-empaques','shopper-marketing','desarrollo-web','experiencia-eventos','diseno-web-apps','creative-technology','ai-creative-studio','visualizacion-3d-interactiva','otro'];
if(!in_array($service,$services,true))response(422,'Selecciona una categoría válida.');
// Session limit supplemented with an IP-based lock file; deploy behind a WAF for robust anti-abuse.
$now=time();$recent=array_values(array_filter($_SESSION['contact_attempts']??[],static fn($t)=>is_int($t)&&$t>$now-3600));
if(count($recent)>=5)response(429,'Demasiados intentos. Por favor, vuelve a intentar más tarde.');
$recent[]=$now;$_SESSION['contact_attempts']=$recent;
$hash=hash('sha256',strtolower($email).'|'.$service.'|'.$message);
if(($_SESSION['last_contact_hash']??'')===$hash && ($now-(int)($_SESSION['last_contact_at']??0)<600))response(409,'Esta solicitud ya fue recibida recientemente.');
// Check the mailing transport before accepting any submission. No simulated success.
$host=getenv('SMTP_HOST')?:'';$user=getenv('SMTP_USER')?:'';$pass=getenv('SMTP_PASS')?:'';
$from=getenv('SMTP_FROM')?:'';
if(!$host || !$user || !$pass || !filter_var($from,FILTER_VALIDATE_EMAIL))response(503,'El envío por correo aún no está configurado. Escríbenos por WhatsApp o correo directo.');
$autoload=__DIR__.'/vendor/autoload.php';
if(!is_file($autoload))response(503,'El servicio de correo todavía no está disponible. Usa WhatsApp o correo directo.');
require_once $autoload;
if(!class_exists(\PHPMailer\PHPMailer\PHPMailer::class))response(503,'Servicio de correo no disponible.');
try{
 $mailer=new \PHPMailer\PHPMailer\PHPMailer(true);
 $mailer->isSMTP();$mailer->Host=$host;$mailer->SMTPAuth=true;$mailer->Username=$user;$mailer->Password=$pass;
 $mailer->Port=(int)(getenv('SMTP_PORT')?:587);
 $mailer->SMTPSecure=(strtolower((string)(getenv('SMTP_ENCRYPTION')?:'tls'))==='ssl') ? \PHPMailer\PHPMailer\PHPMailer::ENCRYPTION_SMTPS : \PHPMailer\PHPMailer\PHPMailer::ENCRYPTION_STARTTLS;
 $mailer->Timeout=12;$mailer->CharSet='UTF-8';$mailer->setFrom($from,'Website Elemente');
 $mailer->addAddress('elemente.digital@gmail.com','Elemente');$mailer->addReplyTo($email,$name);
 $mailer->isHTML(false);$mailer->Subject='Nueva consulta web Elemente — '.($service?:'Consulta general');
 $mailer->Body="Nombre: {$name}\nEmpresa: {$company}\nCorreo: {$email}\nServicio: {$service}\n\nProyecto:\n{$message}\n\nConsentimiento de privacidad: sí";
 $mailer->send();
 $_SESSION['last_contact_hash']=$hash;$_SESSION['last_contact_at']=$now;
 $_SESSION['csrf_token']=bin2hex(random_bytes(32));
 response(200,'Tu solicitud se envió correctamente.',true);
}catch(\Throwable $e){error_log('Elemente contact mailer failure: '.get_class($e));response(502,'No fue posible procesar tu mensaje ahora. Intenta más tarde o utiliza WhatsApp.');}
