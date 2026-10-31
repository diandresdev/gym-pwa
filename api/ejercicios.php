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
    $accion = $input['accion'] ?? '';

    if ($accion === 'crear') {
        $nombre = trim($input['nombre'] ?? '');
        $grupo = trim($input['grupo_muscular'] ?? 'General');
        $equipo = trim($input['equipo'] ?? 'Peso libre');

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
        $stmt = $pdo->prepare("DELETE FROM ejercicios WHERE id = ? AND usuario_id = ?");
        $stmt->execute([$id, $usuario['id']]);
        responderJSON(["mensaje" => "Ejercicio eliminado"]);
    }
}

responderJSON(["error" => "Método o acción no válida"], 400);
?>