<?php
require_once __DIR__ . '/config/auth_guard.php';
date_default_timezone_set('America/Lima');

function obtenerColumnasTabla($pdo, $tabla) {
    static $cache = [];
    if (isset($cache[$tabla])) {
        return $cache[$tabla];
    }
    $stmt = $pdo->prepare("
        SELECT column_name
        FROM information_schema.columns
        WHERE table_schema = current_schema() AND table_name = ?
    ");
    $stmt->execute([$tabla]);
    $cols = $stmt->fetchAll(PDO::FETCH_COLUMN) ?: [];
    $cache[$tabla] = array_flip($cols);
    return $cache[$tabla];
}

function normalizarBool($valor, $default = true) {
    if ($valor === null || $valor === '') return $default;
    if (is_bool($valor)) return $valor;
    return in_array($valor, [1, '1', 't', 'true', 'TRUE'], true);
}

function formatearUsuarioRespuesta($fila, $cols, $incluirPreferencias = true) {
    $res = [
        "id" => (int)$fila['id'],
        "nombre" => $fila['nombre'],
        "correo" => $fila['correo'],
        "tema_oscuro" => normalizarBool($fila['tema_oscuro'] ?? true, true),
        "creado_en" => isset($cols['creado_en']) ? ($fila['creado_en'] ?? null) : null,
        "avatar_color" => (isset($cols['avatar_color']) && !empty($fila['avatar_color'])) ? $fila['avatar_color'] : 'blue',
        "peso_kg" => (isset($cols['peso_kg']) && $fila['peso_kg'] !== null && $fila['peso_kg'] !== '') ? (float)$fila['peso_kg'] : null,
        "altura_cm" => (isset($cols['altura_cm']) && $fila['altura_cm'] !== null && $fila['altura_cm'] !== '') ? (int)$fila['altura_cm'] : null,
        "nivel" => (isset($cols['nivel']) && ($fila['nivel'] ?? '') !== '') ? $fila['nivel'] : null,
        "objetivo" => (isset($cols['objetivo']) && ($fila['objetivo'] ?? '') !== '') ? $fila['objetivo'] : null
    ];

    if ($incluirPreferencias) {
        $desc = isset($cols['descanso_default_sec']) && $fila['descanso_default_sec'] !== null
            ? (int)$fila['descanso_default_sec']
            : 90;
        if (!in_array($desc, [60, 90, 120, 180], true)) {
            $desc = 90;
        }
        $res["descanso_default_sec"] = $desc;
        $res["sonido_descanso"] = isset($cols['sonido_descanso'])
            ? normalizarBool($fila['sonido_descanso'], true)
            : true;
        $res["vibracion_descanso"] = isset($cols['vibracion_descanso'])
            ? normalizarBool($fila['vibracion_descanso'], true)
            : true;
    }

    return $res;
}

function calcularEstadisticasPerfil($pdo, $targetId) {
    $colsHist = obtenerColumnasTabla($pdo, 'historial_series');
    $tieneSesionId = isset($colsHist['sesion_id']);
    $exprSesion = $tieneSesionId
        ? "COALESCE(NULLIF(sesion_id, ''), TO_CHAR(fecha, 'YYYY-MM-DD'))"
        : "TO_CHAR(fecha, 'YYYY-MM-DD')";

    $stmt = $pdo->prepare("
        SELECT {$exprSesion} AS sesion_key,
               TO_CHAR(fecha, 'YYYY-MM-DD') AS fecha_dia,
               ejercicio_id,
               peso,
               repeticiones
        FROM historial_series
        WHERE usuario_id = ?
        ORDER BY fecha ASC, id ASC
    ");
    $stmt->execute([$targetId]);
    $filas = $stmt->fetchAll();

    $sesiones = [];
    $diasActivos = [];
    $volumenTotal = 0.0;

    foreach ($filas as $f) {
        $key = $f['sesion_key'] ?: $f['fecha_dia'];
        $dia = $f['fecha_dia'];
        $ejId = (int)$f['ejercicio_id'];
        $peso = (float)($f['peso'] ?? 0);
        $reps = (int)($f['repeticiones'] ?? 0);

        $volumenTotal += $peso * $reps;
        if ($dia) {
            $diasActivos[$dia] = true;
        }

        if (!isset($sesiones[$key])) {
            $sesiones[$key] = ['best' => []];
        }
        $actual = $sesiones[$key]['best'][$ejId] ?? 0.0;
        if ($peso > $actual) {
            $sesiones[$key]['best'][$ejId] = $peso;
        }
    }

    // Récords: veces en que una sesión supera la marca histórica previa del ejercicio
    $prevMax = [];
    $records = 0;
    foreach ($sesiones as $ses) {
        foreach ($ses['best'] as $ejId => $pesoSes) {
            if (isset($prevMax[$ejId]) && $pesoSes > $prevMax[$ejId]) {
                $records++;
            }
            if (!isset($prevMax[$ejId]) || $pesoSes > $prevMax[$ejId]) {
                $prevMax[$ejId] = $pesoSes;
            }
        }
    }

    // Racha de días consecutivos en America/Lima hasta hoy o ayer
    $fechaCheck = new DateTimeImmutable('now', new DateTimeZone('America/Lima'));
    if (!isset($diasActivos[$fechaCheck->format('Y-m-d')])) {
        $fechaCheck = $fechaCheck->modify('-1 day');
    }
    $racha = 0;
    while (isset($diasActivos[$fechaCheck->format('Y-m-d')])) {
        $racha++;
        $fechaCheck = $fechaCheck->modify('-1 day');
    }

    return [
        "entrenos" => count($sesiones),
        "volumen_kg" => round($volumenTotal, 1),
        "racha_dias" => $racha,
        "records" => $records
    ];
}

function esSchemaPerfilListo($cols) {
    $requeridas = [
        'avatar_color', 'peso_kg', 'altura_cm', 'nivel',
        'objetivo', 'descanso_default_sec', 'sonido_descanso', 'vibracion_descanso'
    ];
    foreach ($requeridas as $c) {
        if (!isset($cols[$c])) return false;
    }
    return true;
}

$metodo = $_SERVER['REQUEST_METHOD'];

if ($metodo === 'GET') {
    $accionGet = $_GET['accion'] ?? '';
    if ($accionGet === 'perfil') {
        $usuario = exigirUsuario($pdo);
        $targetId = obtenerUsuarioObjetivo($pdo, $usuario, $_GET['usuario_id'] ?? null);
        $esPropio = ($targetId === (int)$usuario['id']);

        $cols = obtenerColumnasTabla($pdo, 'usuarios');
        $camposBase = ['id', 'nombre', 'correo', 'tema_oscuro'];
        $camposOpcionales = [
            'creado_en', 'avatar_color', 'peso_kg', 'altura_cm',
            'nivel', 'objetivo', 'descanso_default_sec',
            'sonido_descanso', 'vibracion_descanso'
        ];
        $camposSelect = $camposBase;
        foreach ($camposOpcionales as $c) {
            if (isset($cols[$c])) {
                $camposSelect[] = $c;
            }
        }

        $sql = "SELECT " . implode(', ', $camposSelect) . " FROM usuarios WHERE id = ?";
        $stmt = $pdo->prepare($sql);
        $stmt->execute([$targetId]);
        $filaObjetivo = $stmt->fetch();

        if (!$filaObjetivo) {
            responderJSON(["error" => "Usuario no encontrado"], 404);
        }

        responderJSON([
            "usuario" => formatearUsuarioRespuesta($filaObjetivo, $cols, $esPropio),
            "estadisticas" => calcularEstadisticasPerfil($pdo, $targetId),
            "es_propio" => $esPropio,
            "schema_perfil_listo" => esSchemaPerfilListo($cols)
        ]);
    }

    responderJSON(["error" => "Acción no válida"], 400);
}

if ($metodo !== 'POST') {
    responderJSON(["error" => "Método no permitido"], 405);
}

$input = leerBodyJSON();
$accion = $input['accion'] ?? '';

function insertarCatalogoBaseUsuario($pdo, $usuarioId) {
    $stmtCount = $pdo->prepare("SELECT COUNT(*) FROM ejercicios WHERE usuario_id = ?");
    $stmtCount->execute([$usuarioId]);
    if ((int)$stmtCount->fetchColumn() > 0) {
        return;
    }

    $ejerciciosBase = [
        ['Press de Banca', 'Pecho'],
        ['Press Inclinado con Mancuernas', 'Pecho'],
        ['Aperturas en Polea', 'Pecho'],
        ['Jalón al Pecho', 'Espalda'],
        ['Remo con Barra', 'Espalda'],
        ['Remo en Polea Baja', 'Espalda'],
        ['Face Pull', 'Espalda'],
        ['Sentadilla Libre', 'Pierna'],
        ['Prensa de 45°', 'Pierna'],
        ['Hip Thrust', 'Pierna'],
        ['Peso Muerto Rumano', 'Pierna'],
        ['Curl Femoral', 'Pierna'],
        ['Extensión de Cuádriceps', 'Pierna'],
        ['Elevación de Talones', 'Pierna'],
        ['Press Militar', 'Hombro'],
        ['Elevaciones Laterales', 'Hombro'],
        ['Curl de Bíceps con Barra', 'Brazo'],
        ['Extensión de Tríceps en Polea', 'Brazo']
    ];

    $stmtIns = $pdo->prepare("INSERT INTO ejercicios (nombre, grupo_muscular, usuario_id) VALUES (?, ?, ?)");
    foreach ($ejerciciosBase as [$nombreEj, $grupo]) {
        $stmtIns->execute([$nombreEj, $grupo, $usuarioId]);
    }
}

if ($accion === 'registro') {
    $nombre = trim($input['nombre'] ?? '');
    $correo = strtolower(trim($input['correo'] ?? ''));
    $password = $input['password'] ?? '';
    $secreto = strtolower(trim($input['palabra_secreta'] ?? ''));

    if (!$nombre || !$correo || !$password || !$secreto) {
        responderJSON(["error" => "Completa todos los campos"], 400);
    }

    $passHash = password_hash($password, PASSWORD_DEFAULT);
    $secretoHash = password_hash($secreto, PASSWORD_DEFAULT);
    $token = bin2hex(random_bytes(32));

    try {
        $cols = obtenerColumnasTabla($pdo, 'usuarios');
        $camposRet = ['id', 'nombre', 'correo', 'tema_oscuro'];
        foreach (['creado_en', 'avatar_color', 'peso_kg', 'altura_cm', 'nivel', 'objetivo', 'descanso_default_sec', 'sonido_descanso', 'vibracion_descanso'] as $c) {
            if (isset($cols[$c])) $camposRet[] = $c;
        }

        $stmt = $pdo->prepare("
            INSERT INTO usuarios (nombre, correo, password_hash, palabra_secreta_hash, token_sesion, tema_oscuro)
            VALUES (?, ?, ?, ?, ?, TRUE)
            RETURNING " . implode(', ', $camposRet) . "
        ");
        $stmt->execute([$nombre, $correo, $passHash, $secretoHash, $token]);
        $usuario = $stmt->fetch();

        if (!empty($usuario['id'])) {
            try {
                insertarCatalogoBaseUsuario($pdo, (int)$usuario['id']);
            } catch (Throwable $ignored) {}
        }

        responderJSON([
            "token" => $token,
            "usuario" => formatearUsuarioRespuesta($usuario, $cols, true)
        ], 201);
    } catch (PDOException $e) {
        if ((string)$e->getCode() === '23505') {
            responderJSON(["error" => "Ese correo ya está registrado"], 409);
        }
        error_log("Error en registro (auth.php): " . $e->getMessage());
        responderJSON(["error" => "Error interno al registrar la cuenta"], 500);
    }
}

if ($accion === 'login') {
    $correo = strtolower(trim($input['correo'] ?? ''));
    $password = $input['password'] ?? '';

    $stmt = $pdo->prepare("SELECT * FROM usuarios WHERE correo = ?");
    $stmt->execute([$correo]);
    $usuario = $stmt->fetch();

    if (!$usuario || !password_verify($password, $usuario['password_hash'])) {
        responderJSON(["error" => "Correo o contraseña incorrectos"], 401);
    }

    $token = bin2hex(random_bytes(32));
    $upd = $pdo->prepare("UPDATE usuarios SET token_sesion = ? WHERE id = ?");
    $upd->execute([$token, $usuario['id']]);

    $cols = obtenerColumnasTabla($pdo, 'usuarios');
    responderJSON([
        "token" => $token,
        "usuario" => formatearUsuarioRespuesta($usuario, $cols, true)
    ]);
}

if ($accion === 'recuperar') {
    $correo = strtolower(trim($input['correo'] ?? ''));
    $secreto = strtolower(trim($input['palabra_secreta'] ?? ''));
    $nuevaPass = $input['nueva_password'] ?? '';

    if (!$correo || !$secreto || !$nuevaPass) {
        responderJSON(["error" => "Completa todos los campos de recuperación"], 400);
    }

    $stmt = $pdo->prepare("SELECT id, palabra_secreta_hash FROM usuarios WHERE correo = ?");
    $stmt->execute([$correo]);
    $usuario = $stmt->fetch();

    if (!$usuario || !password_verify($secreto, $usuario['palabra_secreta_hash'])) {
        responderJSON(["error" => "El correo o la palabra secreta no coinciden"], 401);
    }

    $nuevoHash = password_hash($nuevaPass, PASSWORD_DEFAULT);
    $upd = $pdo->prepare("UPDATE usuarios SET password_hash = ? WHERE id = ?");
    $upd->execute([$nuevoHash, $usuario['id']]);

    responderJSON(["mensaje" => "Contraseña actualizada correctamente. Inicia sesión."]);
}

if ($accion === 'cambiar_tema') {
    $usuario = exigirUsuario($pdo);
    $temaOscuro = !empty($input['tema_oscuro']);

    $stmt = $pdo->prepare("UPDATE usuarios SET tema_oscuro = ? WHERE id = ?");
    $stmt->execute([$temaOscuro ? 'true' : 'false', $usuario['id']]);

    responderJSON(["tema_oscuro" => $temaOscuro]);
}

if ($accion === 'actualizar_perfil') {
    $usuario = exigirUsuario($pdo);
    $cols = obtenerColumnasTabla($pdo, 'usuarios');

    $nombre = trim((string)($input['nombre'] ?? ''));
    if ($nombre === '') {
        responderJSON(["error" => "El nombre no puede estar vacío"], 400);
    }
    $nombre = function_exists('mb_substr') ? mb_substr($nombre, 0, 60, 'UTF-8') : substr($nombre, 0, 60);

    $coloresValidos = ['blue', 'green', 'amber', 'pink', 'violet'];
    $avatarColor = trim((string)($input['avatar_color'] ?? 'blue'));
    if (!in_array($avatarColor, $coloresValidos, true)) {
        $avatarColor = 'blue';
    }

    $pesoKg = null;
    if (isset($input['peso_kg']) && $input['peso_kg'] !== '' && $input['peso_kg'] !== null) {
        if (!is_numeric($input['peso_kg'])) {
            responderJSON(["error" => "El peso debe ser numérico"], 400);
        }
        $pesoKg = round((float)$input['peso_kg'], 2);
        if ($pesoKg < 20 || $pesoKg > 400) {
            responderJSON(["error" => "El peso debe estar entre 20 y 400 kg"], 400);
        }
    }

    $alturaCm = null;
    if (isset($input['altura_cm']) && $input['altura_cm'] !== '' && $input['altura_cm'] !== null) {
        if (!is_numeric($input['altura_cm'])) {
            responderJSON(["error" => "La altura debe ser numérica"], 400);
        }
        $alturaCm = (int)round((float)$input['altura_cm']);
        if ($alturaCm < 100 || $alturaCm > 250) {
            responderJSON(["error" => "La altura debe estar entre 100 y 250 cm"], 400);
        }
    }

    $nivelesValidos = ['Principiante', 'Intermedio', 'Avanzado'];
    $nivel = trim((string)($input['nivel'] ?? ''));
    $nivel = $nivel !== '' ? $nivel : null;
    if ($nivel !== null && !in_array($nivel, $nivelesValidos, true)) {
        responderJSON(["error" => "Nivel no válido"], 400);
    }

    $objetivosValidos = ['Fuerza', 'Hipertrofia', 'Bajar grasa'];
    $objetivo = trim((string)($input['objetivo'] ?? ''));
    $objetivo = $objetivo !== '' ? $objetivo : null;
    if ($objetivo !== null && !in_array($objetivo, $objetivosValidos, true)) {
        responderJSON(["error" => "Objetivo no válido"], 400);
    }

    $sets = ['nombre = ?'];
    $params = [$nombre];

    if (isset($cols['avatar_color'])) {
        $sets[] = 'avatar_color = ?';
        $params[] = $avatarColor;
    }
    if (isset($cols['peso_kg'])) {
        $sets[] = 'peso_kg = ?';
        $params[] = $pesoKg;
    }
    if (isset($cols['altura_cm'])) {
        $sets[] = 'altura_cm = ?';
        $params[] = $alturaCm;
    }
    if (isset($cols['nivel'])) {
        $sets[] = 'nivel = ?';
        $params[] = $nivel;
    }
    if (isset($cols['objetivo'])) {
        $sets[] = 'objetivo = ?';
        $params[] = $objetivo;
    }

    $params[] = $usuario['id'];
    $stmtUpd = $pdo->prepare("UPDATE usuarios SET " . implode(', ', $sets) . " WHERE id = ?");
    $stmtUpd->execute($params);

    $camposRet = ['id', 'nombre', 'correo', 'tema_oscuro'];
    foreach (['creado_en', 'avatar_color', 'peso_kg', 'altura_cm', 'nivel', 'objetivo', 'descanso_default_sec', 'sonido_descanso', 'vibracion_descanso'] as $c) {
        if (isset($cols[$c])) $camposRet[] = $c;
    }
    $stmtSel = $pdo->prepare("SELECT " . implode(', ', $camposRet) . " FROM usuarios WHERE id = ?");
    $stmtSel->execute([$usuario['id']]);
    $actualizado = $stmtSel->fetch();

    responderJSON([
        "mensaje" => "Perfil actualizado",
        "usuario" => formatearUsuarioRespuesta($actualizado, $cols, true),
        "schema_perfil_listo" => esSchemaPerfilListo($cols)
    ]);
}

if ($accion === 'actualizar_preferencias') {
    $usuario = exigirUsuario($pdo);
    $cols = obtenerColumnasTabla($pdo, 'usuarios');

    $descanso = isset($input['descanso_default_sec']) ? (int)$input['descanso_default_sec'] : 90;
    if (!in_array($descanso, [60, 90, 120, 180], true)) {
        responderJSON(["error" => "Descanso por defecto no válido (60, 90, 120 o 180 s)"], 400);
    }

    $sonido = isset($input['sonido_descanso']) ? !empty($input['sonido_descanso']) : true;
    $vibracion = isset($input['vibracion_descanso']) ? !empty($input['vibracion_descanso']) : true;

    $sets = [];
    $params = [];

    if (isset($cols['descanso_default_sec'])) {
        $sets[] = 'descanso_default_sec = ?';
        $params[] = $descanso;
    }
    if (isset($cols['sonido_descanso'])) {
        $sets[] = 'sonido_descanso = ?';
        $params[] = $sonido ? 'true' : 'false';
    }
    if (isset($cols['vibracion_descanso'])) {
        $sets[] = 'vibracion_descanso = ?';
        $params[] = $vibracion ? 'true' : 'false';
    }

    if (!empty($sets)) {
        $params[] = $usuario['id'];
        $stmtUpd = $pdo->prepare("UPDATE usuarios SET " . implode(', ', $sets) . " WHERE id = ?");
        $stmtUpd->execute($params);
    }

    responderJSON([
        "mensaje" => "Preferencias guardadas",
        "preferencias" => [
            "descanso_default_sec" => $descanso,
            "sonido_descanso" => $sonido,
            "vibracion_descanso" => $vibracion
        ],
        "schema_perfil_listo" => esSchemaPerfilListo($cols)
    ]);
}

if ($accion === 'cambiar_password') {
    $usuario = exigirUsuario($pdo);
    $passActual = (string)($input['password_actual'] ?? '');
    $nuevaPass = (string)($input['nueva_password'] ?? '');

    if ($passActual === '' || $nuevaPass === '') {
        responderJSON(["error" => "Completa la contraseña actual y la nueva"], 400);
    }

    $len = function_exists('mb_strlen') ? mb_strlen($nuevaPass, 'UTF-8') : strlen($nuevaPass);
    if ($len < 6) {
        responderJSON(["error" => "La nueva contraseña debe tener al menos 6 caracteres"], 400);
    }

    $stmt = $pdo->prepare("SELECT id, password_hash FROM usuarios WHERE id = ?");
    $stmt->execute([$usuario['id']]);
    $fila = $stmt->fetch();

    if (!$fila || !password_verify($passActual, $fila['password_hash'])) {
        // 400 evita que el interceptor global 401 cierre la sesión cuando el usuario falla su clave actual
        responderJSON(["error" => "La contraseña actual no es correcta"], 400);
    }

    $nuevoHash = password_hash($nuevaPass, PASSWORD_DEFAULT);
    $upd = $pdo->prepare("UPDATE usuarios SET password_hash = ? WHERE id = ?");
    $upd->execute([$nuevoHash, $usuario['id']]);

    responderJSON(["mensaje" => "Contraseña actualizada correctamente"]);
}

responderJSON(["error" => "Acción no válida"], 400);
?>
