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

    responderJSON([
        "perfiles_disponibles" => $stmtPerfiles->fetchAll(),
        "solicitudes_pendientes" => $stmtPendientes->fetchAll()
    ]);
}

if ($metodo === 'POST') {
    $input = leerBodyJSON();
    $accion = $input['accion'] ?? '';

    if ($accion === 'invitar') {
        $correoDestino = strtolower(texto($input['correo'] ?? '', 120));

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
        $decision = texto($input['decision'] ?? '', 20); // 'aceptar' o 'rechazar'

        // Antes cualquier valor distinto de "aceptar" borraba la solicitud
        if ($decision !== 'aceptar' && $decision !== 'rechazar') {
            responderJSON(["error" => "Decisión no válida"], 400);
        }

        // Solo se puede responder a solicitudes pendientes dirigidas a mí
        $stmtSol = $pdo->prepare("
            SELECT id, propietario_id, invitado_id
            FROM permisos_compartidos
            WHERE id = ? AND propietario_id = ? AND estado = 'pendiente'
        ");
        $stmtSol->execute([$solicitudId, $usuario['id']]);
        $sol = $stmtSol->fetch();

        if (!$sol) {
            responderJSON(["error" => "Solicitud no encontrada"], 404);
        }

        if ($decision === 'aceptar') {
            try {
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
            } catch (PDOException $e) {
                if ($pdo->inTransaction()) $pdo->rollBack();
                throw $e;
            }

            responderJSON(["mensaje" => "Vínculo compartido activado"]);
        }

        $del = $pdo->prepare("DELETE FROM permisos_compartidos WHERE id = ?");
        $del->execute([$solicitudId]);
        responderJSON(["mensaje" => "Solicitud rechazada"]);
    }
}

responderJSON(["error" => "Acción no válida"], 400);