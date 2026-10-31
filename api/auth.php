<?php
require_once __DIR__ . '/config/auth_guard.php';

$input = leerBodyJSON();
$accion = $input['accion'] ?? '';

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
        $stmt = $pdo->prepare("
            INSERT INTO usuarios (nombre, correo, password_hash, palabra_secreta_hash, token_sesion, tema_oscuro)
            VALUES (?, ?, ?, ?, ?, TRUE)
            RETURNING id, nombre, correo, tema_oscuro
        ");
        $stmt->execute([$nombre, $correo, $passHash, $secretoHash, $token]);
        $usuario = $stmt->fetch();

        responderJSON([
            "token" => $token,
            "usuario" => [
                "id" => (int)$usuario['id'],
                "nombre" => $usuario['nombre'],
                "correo" => $usuario['correo'],
                "tema_oscuro" => (bool)$usuario['tema_oscuro']
            ]
        ], 201);
    } catch (PDOException $e) {
        responderJSON(["error" => "Ese correo ya está registrado"], 409);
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

    responderJSON([
        "token" => $token,
        "usuario" => [
            "id" => (int)$usuario['id'],
            "nombre" => $usuario['nombre'],
            "correo" => $usuario['correo'],
            "tema_oscuro" => (bool)$usuario['tema_oscuro']
        ]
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

responderJSON(["error" => "Acción no válida"], 400);
?>