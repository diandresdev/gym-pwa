<?php
require_once __DIR__ . '/config/auth_guard.php';

$input = leerBodyJSON();
$accion = texto($input['accion'] ?? '', 30);

function datosUsuarioPublico($usuario) {
    return [
        "id" => (int)$usuario['id'],
        "nombre" => $usuario['nombre'],
        "correo" => $usuario['correo'],
        "tema_oscuro" => (bool)$usuario['tema_oscuro']
    ];
}

if ($accion === 'registro') {
    $nombre = texto($input['nombre'] ?? '', 60);
    $correo = strtolower(texto($input['correo'] ?? '', 120));
    $password = is_string($input['password'] ?? null) ? $input['password'] : '';
    $secreto = strtolower(texto($input['palabra_secreta'] ?? '', 60));

    if (!$nombre || !$correo || !$password || !$secreto) {
        responderJSON(["error" => "Completa todos los campos"], 400);
    }
    if (!filter_var($correo, FILTER_VALIDATE_EMAIL)) {
        responderJSON(["error" => "El correo no es válido"], 400);
    }
    if (strlen($password) < 8) {
        responderJSON(["error" => "La contraseña debe tener al menos 8 caracteres"], 400);
    }
    if (strlen($secreto) < 4) {
        responderJSON(["error" => "La palabra secreta debe tener al menos 4 caracteres"], 400);
    }

    $passHash = password_hash($password, PASSWORD_DEFAULT);
    $secretoHash = password_hash($secreto, PASSWORD_DEFAULT);
    $token = bin2hex(random_bytes(32));

    try {
        $stmt = $pdo->prepare("
            INSERT INTO usuarios (nombre, correo, password_hash, palabra_secreta_hash, token_sesion, tema_oscuro)
            VALUES (?, ?, ?, ?, ?, TRUE)
            RETURNING id, nombre, correo, tema_oscuro
        ");
        $stmt->execute([$nombre, $correo, $passHash, $secretoHash, hashToken($token)]);
        $usuario = $stmt->fetch();

        responderJSON(["token" => $token, "usuario" => datosUsuarioPublico($usuario)], 201);
    } catch (PDOException $e) {
        if ($e->getCode() === '23505') { // correo duplicado
            responderJSON(["error" => "Ese correo ya está registrado"], 409);
        }
        throw $e;
    }
}

if ($accion === 'login') {
    $correo = strtolower(texto($input['correo'] ?? '', 120));
    $password = is_string($input['password'] ?? null) ? $input['password'] : '';

    exigirSinBloqueo($pdo, 'login', $correo);

    $stmt = $pdo->prepare("SELECT * FROM usuarios WHERE correo = ?");
    $stmt->execute([$correo]);
    $usuario = $stmt->fetch();

    if (!$usuario || !password_verify($password, $usuario['password_hash'])) {
        registrarIntentoFallido($pdo, 'login', $correo);
        responderJSON(["error" => "Correo o contraseña incorrectos"], 401);
    }

    limpiarIntentos($pdo, 'login', $correo);

    $token = bin2hex(random_bytes(32));
    $upd = $pdo->prepare("UPDATE usuarios SET token_sesion = ? WHERE id = ?");
    $upd->execute([hashToken($token), $usuario['id']]);

    responderJSON(["token" => $token, "usuario" => datosUsuarioPublico($usuario)]);
}

if ($accion === 'recuperar') {
    $correo = strtolower(texto($input['correo'] ?? '', 120));
    $secreto = strtolower(texto($input['palabra_secreta'] ?? '', 60));
    $nuevaPass = is_string($input['nueva_password'] ?? null) ? $input['nueva_password'] : '';

    if (!$correo || !$secreto || !$nuevaPass) {
        responderJSON(["error" => "Completa todos los campos de recuperación"], 400);
    }
    if (strlen($nuevaPass) < 8) {
        responderJSON(["error" => "La nueva contraseña debe tener al menos 8 caracteres"], 400);
    }

    exigirSinBloqueo($pdo, 'recuperar', $correo);

    $stmt = $pdo->prepare("SELECT id, palabra_secreta_hash FROM usuarios WHERE correo = ?");
    $stmt->execute([$correo]);
    $usuario = $stmt->fetch();

    if (!$usuario || !password_verify($secreto, $usuario['palabra_secreta_hash'])) {
        registrarIntentoFallido($pdo, 'recuperar', $correo);
        responderJSON(["error" => "El correo o la palabra secreta no coinciden"], 401);
    }

    limpiarIntentos($pdo, 'recuperar', $correo);

    // Además de cambiar la contraseña, se cierran todas las sesiones abiertas.
    $nuevoHash = password_hash($nuevaPass, PASSWORD_DEFAULT);
    $upd = $pdo->prepare("UPDATE usuarios SET password_hash = ?, token_sesion = NULL WHERE id = ?");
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

if ($accion === 'logout') {
    $usuario = exigirUsuario($pdo);
    $stmt = $pdo->prepare("UPDATE usuarios SET token_sesion = NULL WHERE id = ?");
    $stmt->execute([$usuario['id']]);
    responderJSON(["mensaje" => "Sesión cerrada"]);
}

responderJSON(["error" => "Acción no válida"], 400);
