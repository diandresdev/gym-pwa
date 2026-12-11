<?php
ini_set('display_errors', '0');
ini_set('display_startup_errors', '0');
ini_set('log_errors', '1');
error_reporting(E_ALL);
require_once __DIR__ . '/db.php';

function responderJSON($datos, $codigo = 200) {
    http_response_code($codigo);
    echo json_encode($datos);
    exit;
}

function leerBodyJSON() {
    $raw = file_get_contents("php://input");
    return json_decode($raw, true) ?? [];
}

function exigirUsuario($pdo) {
    $headers = function_exists('getallheaders') ? getallheaders() : [];
    $authHeader = $headers['Authorization'] ?? $headers['authorization'] ?? $_SERVER['HTTP_AUTHORIZATION'] ?? '';

    if (preg_match('/Bearer\s(\S+)/', $authHeader, $matches)) {
        $token = $matches[1];
        $stmt = $pdo->prepare("SELECT id, nombre, correo, tema_oscuro FROM usuarios WHERE token_sesion = ?");
        $stmt->execute([$token]);
        $usuario = $stmt->fetch();
        if ($usuario) {
            return $usuario;
        }
    }

    responderJSON(["error" => "Sesión expirada o no autorizada"], 401);
}

// Determina qué ID consultar (el propio o el de la cuenta compartida en modo lectura)
function obtenerUsuarioObjetivo($pdo, $usuarioActual, $idSolicitado = null) {
    if (!$idSolicitado || (int)$idSolicitado === (int)$usuarioActual['id']) {
        return (int)$usuarioActual['id'];
    }

    $stmt = $pdo->prepare("
        SELECT id FROM permisos_compartidos 
        WHERE propietario_id = ? AND invitado_id = ? AND estado = 'aceptado'
    ");
    $stmt->execute([(int)$idSolicitado, (int)$usuarioActual['id']]);

    if ($stmt->fetch()) {
        return (int)$idSolicitado;
    }

    responderJSON(["error" => "No tienes permiso para ver esta cuenta"], 403);
}
?>