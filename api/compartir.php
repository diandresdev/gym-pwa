<?php
require_once __DIR__ . '/config/auth_guard.php';

$usuario = exigirUsuario($pdo);
$metodo = $_SERVER['REQUEST_METHOD'];

if ($metodo === 'GET') {
    // 1. Cuentas que ya me dieron permiso para ver su entrenamiento
    $stmtPerfiles = $pdo->prepare("
        SELECT u.id, u.nombre, u.correo
        FROM permisos_compartidos p
        INNER JOIN usuarios u ON u.id = p.propietario_id
        WHERE p.invitado_id = ? AND p.estado = 'aceptado'
        ORDER BY u.nombre ASC
    ");
    $stmtPerfiles->execute([$usuario['id']]);

    // 2. Solicitudes pendientes donde me piden permiso para compartir
    $stmtPendientes = $pdo->prepare("
        SELECT p.id AS solicitud_id, u.nombre, u.correo
        FROM permisos_compartidos p
        INNER JOIN usuarios u ON u.id = p.invitado_id
        WHERE p.propietario_id = ? AND p.estado = 'pendiente'
        ORDER BY p.creado_en DESC
    ");
    $stmtPendientes->execute([$usuario['id']]);

    // 3. Vínculos aceptados (para ver o revocar desde Perfil v2)
    $stmtActivos = $pdo->prepare("
        SELECT DISTINCT ON (u.id)
               p.id AS solicitud_id,
               u.id AS usuario_id,
               u.nombre,
               u.correo
        FROM permisos_compartidos p
        INNER JOIN usuarios u
          ON u.id = CASE WHEN p.propietario_id = ? THEN p.invitado_id ELSE p.propietario_id END
        WHERE (p.propietario_id = ? OR p.invitado_id = ?) AND p.estado = 'aceptado'
        ORDER BY u.id ASC, p.id ASC
    ");
    $stmtActivos->execute([$usuario['id'], $usuario['id'], $usuario['id']]);

    responderJSON([
        "perfiles_disponibles" => $stmtPerfiles->fetchAll(),
        "solicitudes_pendientes" => $stmtPendientes->fetchAll(),
        "compartidos_activos" => $stmtActivos->fetchAll()
    ]);
}

if ($metodo === 'POST') {
    $input = leerBodyJSON();
    $accion = $input['accion'] ?? '';

    if ($accion === 'invitar') {
        $correoDestino = strtolower(trim($input['correo'] ?? ''));

        if (!$correoDestino || $correoDestino === strtolower($usuario['correo'])) {
            responderJSON(["error" => "Ingresa el correo válido de otra cuenta"], 400);
        }

        $stmtUser = $pdo->prepare("SELECT id, nombre FROM usuarios WHERE correo = ?");
        $stmtUser->execute([$correoDestino]);
        $destinatario = $stmtUser->fetch();

        if (!$destinatario) {
            responderJSON(["error" => "No existe ningún usuario registrado con ese correo"], 404);
        }

        $stmtInsert = $pdo->prepare("
            INSERT INTO permisos_compartidos (propietario_id, invitado_id, estado)
            VALUES (?, ?, 'pendiente')
            ON CONFLICT (propietario_id, invitado_id) DO NOTHING
        ");
        $stmtInsert->execute([$destinatario['id'], $usuario['id']]);

        responderJSON(["mensaje" => "Solicitud enviada a " . $destinatario['nombre']]);
    }

    if ($accion === 'responder') {
        $solicitudId = (int)($input['solicitud_id'] ?? 0);
        $decision = $input['decision'] ?? ''; // 'aceptar' o 'rechazar'

        $stmtSol = $pdo->prepare("
            SELECT id, propietario_id, invitado_id 
            FROM permisos_compartidos 
            WHERE id = ? AND propietario_id = ?
        ");
        $stmtSol->execute([$solicitudId, $usuario['id']]);
        $sol = $stmtSol->fetch();

        if (!$sol) {
            responderJSON(["error" => "Solicitud no encontrada"], 404);
        }

        if ($decision === 'aceptar') {
            $pdo->beginTransaction();
            // Aprueba que el invitado vea mi cuenta
            $upd = $pdo->prepare("UPDATE permisos_compartidos SET estado = 'aceptado' WHERE id = ?");
            $upd->execute([$solicitudId]);

            // Habilita el acceso mutuo para que yo también vea la suya
            $mutuo = $pdo->prepare("
                INSERT INTO permisos_compartidos (propietario_id, invitado_id, estado)
                VALUES (?, ?, 'aceptado')
                ON CONFLICT (propietario_id, invitado_id) 
                DO UPDATE SET estado = 'aceptado'
            ");
            $mutuo->execute([$sol['invitado_id'], $sol['propietario_id']]);
            $pdo->commit();

            responderJSON(["mensaje" => "Vínculo compartido activado"]);
        } else {
            $del = $pdo->prepare("DELETE FROM permisos_compartidos WHERE id = ?");
            $del->execute([$solicitudId]);
            responderJSON(["mensaje" => "Solicitud rechazada"]);
        }
    }

    if ($accion === 'revocar') {
        $otroUsuarioId = (int)($input['usuario_id'] ?? 0);
        $solicitudId = (int)($input['solicitud_id'] ?? 0);

        if (!$otroUsuarioId && $solicitudId > 0) {
            $stmtFind = $pdo->prepare("
                SELECT propietario_id, invitado_id
                FROM permisos_compartidos
                WHERE id = ? AND (propietario_id = ? OR invitado_id = ?)
            ");
            $stmtFind->execute([$solicitudId, $usuario['id'], $usuario['id']]);
            $fila = $stmtFind->fetch();
            if ($fila) {
                $otroUsuarioId = ((int)$fila['propietario_id'] === (int)$usuario['id'])
                    ? (int)$fila['invitado_id']
                    : (int)$fila['propietario_id'];
            }
        }

        if ($otroUsuarioId <= 0 || $otroUsuarioId === (int)$usuario['id']) {
            responderJSON(["error" => "Vínculo compartido no encontrado"], 404);
        }

        $stmtDel = $pdo->prepare("
            DELETE FROM permisos_compartidos
            WHERE (propietario_id = ? AND invitado_id = ?)
               OR (propietario_id = ? AND invitado_id = ?)
        ");
        $stmtDel->execute([$usuario['id'], $otroUsuarioId, $otroUsuarioId, $usuario['id']]);

        responderJSON(["mensaje" => "Acceso compartido revocado"]);
    }
}

responderJSON(["error" => "Acción no válida"], 400);
?>
