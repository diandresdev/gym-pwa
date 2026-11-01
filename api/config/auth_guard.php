<?php
if (basename($_SERVER['SCRIPT_FILENAME'] ?? '') === basename(__FILE__)) {
    http_response_code(403);
    exit;
}

// Nunca mostrar errores de PHP al cliente (filtran rutas y datos internos).
ini_set('display_errors', 0);
ini_set('display_startup_errors', 0);
error_reporting(E_ALL);

require_once __DIR__ . '/db.php';

function responderJSON($datos, $codigo = 200) {
    http_response_code($codigo);
    echo json_encode($datos);
    exit;
}

// Cualquier error no controlado se registra en el log y el cliente recibe un JSON limpio.
set_exception_handler(function ($e) {
    error_log('Error no controlado: ' . $e->getMessage());
    responderJSON(["error" => "Error interno del servidor"], 500);
});

function leerBodyJSON($maxBytes = 1048576) {
    $raw = file_get_contents("php://input");
    if (strlen($raw) > $maxBytes) {
        responderJSON(["error" => "El contenido enviado es demasiado grande"], 413);
    }
    $datos = json_decode($raw, true);
    return is_array($datos) ? $datos : [];
}

// Solo acepta texto; evita errores si llega un array u objeto donde se espera un string.
function texto($valor, $max = 255) {
    if (!is_string($valor)) return '';
    return substr(trim($valor), 0, $max);
}

// El token se guarda como hash SHA-256: si se filtra la base, los tokens no sirven.
function hashToken($token) {
    return hash('sha256', $token);
}

function exigirUsuario($pdo) {
    $headers = function_exists('getallheaders') ? getallheaders() : [];
    $authHeader = $headers['Authorization'] ?? $headers['authorization'] ?? $_SERVER['HTTP_AUTHORIZATION'] ?? '';

    if (preg_match('/Bearer\s(\S+)/', $authHeader, $matches)) {
        $stmt = $pdo->prepare("SELECT id, nombre, correo, tema_oscuro FROM usuarios WHERE token_sesion = ?");
        $stmt->execute([hashToken($matches[1])]);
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

// Verifica que un ejercicio pertenezca al usuario (evita usar ejercicios ajenos).
function ejercicioEsDelUsuario($pdo, $ejercicioId, $usuarioId) {
    $stmt = $pdo->prepare("SELECT 1 FROM ejercicios WHERE id = ? AND usuario_id = ?");
    $stmt->execute([(int)$ejercicioId, (int)$usuarioId]);
    return (bool)$stmt->fetchColumn();
}

// ---------- Límite de intentos (login / recuperar) ----------
// Usa una tabla propia que se crea sola la primera vez. Si algo falla, no bloquea el acceso.

function ipCliente() {
    $xff = $_SERVER['HTTP_X_FORWARDED_FOR'] ?? '';
    if ($xff) return trim(explode(',', $xff)[0]);
    return $_SERVER['REMOTE_ADDR'] ?? 'desconocida';
}

function claveIntentos($accion, $correo) {
    return hash('sha256', $accion . '|' . $correo . '|' . ipCliente());
}

function crearTablaIntentos($pdo) {
    $pdo->exec("CREATE TABLE IF NOT EXISTS intentos_acceso (
        id BIGSERIAL PRIMARY KEY,
        clave TEXT NOT NULL,
        creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )");
    $pdo->exec("CREATE INDEX IF NOT EXISTS idx_intentos_clave ON intentos_acceso (clave, creado_en)");
}

function exigirSinBloqueo($pdo, $accion, $correo, $max = 5, $ventanaMin = 15) {
    $clave = claveIntentos($accion, $correo);
    $sql = "SELECT COUNT(*) FROM intentos_acceso WHERE clave = ? AND creado_en > NOW() - (?::int * INTERVAL '1 minute')";
    try {
        try {
            $stmt = $pdo->prepare($sql);
            $stmt->execute([$clave, $ventanaMin]);
        } catch (PDOException $e) {
            if ($e->getCode() !== '42P01') throw $e; // tabla inexistente: crearla y reintentar
            crearTablaIntentos($pdo);
            $stmt = $pdo->prepare($sql);
            $stmt->execute([$clave, $ventanaMin]);
        }
        $cantidad = (int)$stmt->fetchColumn();
    } catch (PDOException $e) {
        error_log('Límite de intentos no disponible: ' . $e->getMessage());
        return;
    }

    if ($cantidad >= $max) {
        responderJSON(["error" => "Demasiados intentos. Espera $ventanaMin minutos e inténtalo de nuevo."], 429);
    }
}

function registrarIntentoFallido($pdo, $accion, $correo) {
    try {
        $stmt = $pdo->prepare("INSERT INTO intentos_acceso (clave) VALUES (?)");
        $stmt->execute([claveIntentos($accion, $correo)]);
        if (random_int(1, 50) === 1) {
            $pdo->exec("DELETE FROM intentos_acceso WHERE creado_en < NOW() - INTERVAL '1 day'");
        }
    } catch (PDOException $e) {
        error_log('No se pudo registrar el intento: ' . $e->getMessage());
    }
}

function limpiarIntentos($pdo, $accion, $correo) {
    try {
        $stmt = $pdo->prepare("DELETE FROM intentos_acceso WHERE clave = ?");
        $stmt->execute([claveIntentos($accion, $correo)]);
    } catch (PDOException $e) {
        // sin tabla o sin intentos: no importa
    }
}
