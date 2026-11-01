<?php
require_once __DIR__ . '/config/auth_guard.php';

$usuario = exigirUsuario($pdo);
$metodo = $_SERVER['REQUEST_METHOD'];

if ($metodo === 'GET') {
    $targetId = obtenerUsuarioObjetivo($pdo, $usuario, $_GET['usuario_id'] ?? null);

    $stmt = $pdo->prepare("
        SELECT id, nombre, grupo_muscular, equipo
        FROM ejercicios
        WHERE usuario_id = ?
        ORDER BY grupo_muscular ASC, nombre ASC
    ");
    $stmt->execute([$targetId]);
    responderJSON($stmt->fetchAll());
}

if ($metodo === 'POST') {
    $input = leerBodyJSON();
    $accion = texto($input['accion'] ?? '', 30);

    if ($accion === 'crear') {
        $nombre = texto($input['nombre'] ?? '', 100);
        $grupo = texto($input['grupo_muscular'] ?? '', 50) ?: 'General';
        $equipo = texto($input['equipo'] ?? '', 50) ?: 'Peso libre';

        if (!$nombre) {
            responderJSON(["error" => "Escribe el nombre del ejercicio"], 400);
        }

        $stmt = $pdo->prepare("
            INSERT INTO ejercicios (usuario_id, nombre, grupo_muscular, equipo)
            VALUES (?, ?, ?, ?)
            RETURNING id, nombre, grupo_muscular, equipo
        ");
        $stmt->execute([$usuario['id'], $nombre, $grupo, $equipo]);
        responderJSON($stmt->fetch(), 201);
    }

    if ($accion === 'eliminar') {
        $id = (int)($input['id'] ?? 0);
        // ON DELETE CASCADE: también se borran su historial y sus asignaciones a rutinas
        $stmt = $pdo->prepare("DELETE FROM ejercicios WHERE id = ? AND usuario_id = ?");
        $stmt->execute([$id, $usuario['id']]);
        responderJSON(["mensaje" => "Ejercicio eliminado"]);
    }
}

responderJSON(["error" => "Método o acción no válida"], 400);
