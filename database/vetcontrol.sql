CREATE DATABASE IF NOT EXISTS vetcontrol2 CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE vetcontrol;

SET FOREIGN_KEY_CHECKS = 0;
DROP VIEW IF EXISTS vwCitasDelDia, vwHistorialMascota, vwIngresosMes, vwIngresosServicio, vwVacunasPorVencer;
DROP TABLE IF EXISTS RecetaDet, Receta, Vacunacion, Vacuna, Pago, AtencionDet, Atencion, CitaDet, Cita, Servicio, CategoriaServicio, HorarioVeterinario, Veterinario, Especialidad, Mascota, Raza, Especie, Cliente, MetodoPago, Configuracion, Bitacora, Usuario, Rol;
SET FOREIGN_KEY_CHECKS = 1;

CREATE TABLE Rol (
  RolID BIGINT NOT NULL AUTO_INCREMENT,
  Nombre VARCHAR(20) NOT NULL,
  Comentarios VARCHAR(255) NULL,
  PRIMARY KEY (RolID),
  UNIQUE KEY UQ_RolNombre (Nombre)
) ENGINE=InnoDB;

CREATE TABLE Usuario (
  UsuarioID VARCHAR(16) NOT NULL,
  RolID BIGINT NOT NULL,
  Nombre VARCHAR(100) NOT NULL,
  Email VARCHAR(60) NOT NULL,
  Telefono VARCHAR(20) NULL,
  ClaveHash VARCHAR(255) NOT NULL,
  Activo TINYINT(1) NOT NULL DEFAULT 1,
  UltimoAcceso DATETIME NULL,
  Comentarios VARCHAR(255) NULL,
  PRIMARY KEY (UsuarioID),
  UNIQUE KEY UQ_UsuarioEmail (Email),
  CONSTRAINT FK_UsuarioRol FOREIGN KEY (RolID) REFERENCES Rol (RolID)
) ENGINE=InnoDB;

CREATE TABLE Bitacora (
  BitacoraID BIGINT NOT NULL AUTO_INCREMENT,
  UsuarioID VARCHAR(16) NOT NULL,
  Accion VARCHAR(30) NOT NULL,
  Detalle VARCHAR(255) NULL,
  Fecha DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (BitacoraID),
  CONSTRAINT FK_BitacoraUsuario FOREIGN KEY (UsuarioID) REFERENCES Usuario (UsuarioID)
) ENGINE=InnoDB;

CREATE TABLE Configuracion (
  Parametro VARCHAR(30) NOT NULL,
  Valor VARCHAR(100) NOT NULL,
  Descripcion VARCHAR(255) NULL,
  PRIMARY KEY (Parametro)
) ENGINE=InnoDB;

CREATE TABLE MetodoPago (
  MetodoPagoID BIGINT NOT NULL AUTO_INCREMENT,
  Nombre VARCHAR(30) NOT NULL,
  Activo TINYINT(1) NOT NULL DEFAULT 1,
  PRIMARY KEY (MetodoPagoID),
  UNIQUE KEY UQ_MetodoPagoNombre (Nombre)
) ENGINE=InnoDB;

CREATE TABLE Cliente (
  ClienteID BIGINT NOT NULL AUTO_INCREMENT,
  Nombre VARCHAR(100) NOT NULL,
  Identidad VARCHAR(15) NULL,
  Telefono VARCHAR(20) NULL,
  Celular VARCHAR(20) NULL,
  Email VARCHAR(60) NULL,
  Direccion VARCHAR(255) NULL,
  FechaRegistro DATE NOT NULL,
  Activo TINYINT(1) NOT NULL DEFAULT 1,
  Comentarios VARCHAR(255) NULL,
  PRIMARY KEY (ClienteID),
  UNIQUE KEY UQ_ClienteIdentidad (Identidad)
) ENGINE=InnoDB;

CREATE TABLE Especie (
  EspecieID BIGINT NOT NULL AUTO_INCREMENT,
  Nombre VARCHAR(30) NOT NULL,
  PRIMARY KEY (EspecieID),
  UNIQUE KEY UQ_EspecieNombre (Nombre)
) ENGINE=InnoDB;

CREATE TABLE Raza (
  RazaID BIGINT NOT NULL AUTO_INCREMENT,
  EspecieID BIGINT NOT NULL,
  Nombre VARCHAR(50) NOT NULL,
  PRIMARY KEY (RazaID),
  UNIQUE KEY UQ_RazaEspecieNombre (EspecieID, Nombre),
  CONSTRAINT FK_RazaEspecie FOREIGN KEY (EspecieID) REFERENCES Especie (EspecieID)
) ENGINE=InnoDB;

CREATE TABLE Mascota (
  MascotaID BIGINT NOT NULL AUTO_INCREMENT,
  ClienteID BIGINT NOT NULL,
  EspecieID BIGINT NOT NULL,
  RazaID BIGINT NULL,
  Nombre VARCHAR(50) NOT NULL,
  Sexo CHAR(1) NOT NULL,
  FechaNacimiento DATE NULL,
  Peso DECIMAL(6,2) NULL,
  Color VARCHAR(30) NULL,
  Esterilizado TINYINT(1) NOT NULL DEFAULT 0,
  Observaciones VARCHAR(255) NULL,
  Activo TINYINT(1) NOT NULL DEFAULT 1,
  PRIMARY KEY (MascotaID),
  CONSTRAINT FK_MascotaCliente FOREIGN KEY (ClienteID) REFERENCES Cliente (ClienteID),
  CONSTRAINT FK_MascotaEspecie FOREIGN KEY (EspecieID) REFERENCES Especie (EspecieID),
  CONSTRAINT FK_MascotaRaza FOREIGN KEY (RazaID) REFERENCES Raza (RazaID),
  CONSTRAINT CK_MascotaSexo CHECK (Sexo IN ('M','H')),
  CONSTRAINT CK_MascotaPeso CHECK (Peso IS NULL OR Peso >= 0)
) ENGINE=InnoDB;

CREATE TABLE Especialidad (
  EspecialidadID BIGINT NOT NULL AUTO_INCREMENT,
  Nombre VARCHAR(50) NOT NULL,
  PRIMARY KEY (EspecialidadID),
  UNIQUE KEY UQ_EspecialidadNombre (Nombre)
) ENGINE=InnoDB;

CREATE TABLE Veterinario (
  VeterinarioID BIGINT NOT NULL AUTO_INCREMENT,
  EspecialidadID BIGINT NOT NULL,
  UsuarioID VARCHAR(16) NULL,
  Nombre VARCHAR(100) NOT NULL,
  Colegiacion VARCHAR(20) NULL,
  Telefono VARCHAR(20) NULL,
  Email VARCHAR(60) NULL,
  Activo TINYINT(1) NOT NULL DEFAULT 1,
  PRIMARY KEY (VeterinarioID),
  UNIQUE KEY UQ_VeterinarioUsuario (UsuarioID),
  CONSTRAINT FK_VeterinarioEspecialidad FOREIGN KEY (EspecialidadID) REFERENCES Especialidad (EspecialidadID),
  CONSTRAINT FK_VeterinarioUsuario FOREIGN KEY (UsuarioID) REFERENCES Usuario (UsuarioID)
) ENGINE=InnoDB;

CREATE TABLE HorarioVeterinario (
  HorarioID BIGINT NOT NULL AUTO_INCREMENT,
  VeterinarioID BIGINT NOT NULL,
  DiaSemana TINYINT NOT NULL,
  HoraInicio TIME NOT NULL,
  HoraFin TIME NOT NULL,
  PRIMARY KEY (HorarioID),
  CONSTRAINT FK_HorarioVeterinario FOREIGN KEY (VeterinarioID) REFERENCES Veterinario (VeterinarioID),
  CONSTRAINT CK_HorarioDia CHECK (DiaSemana BETWEEN 1 AND 7),
  CONSTRAINT CK_HorarioHoras CHECK (HoraFin > HoraInicio)
) ENGINE=InnoDB;

CREATE TABLE CategoriaServicio (
  CategoriaServicioID BIGINT NOT NULL AUTO_INCREMENT,
  Nombre VARCHAR(40) NOT NULL,
  PRIMARY KEY (CategoriaServicioID),
  UNIQUE KEY UQ_CategoriaServicioNombre (Nombre)
) ENGINE=InnoDB;

CREATE TABLE Servicio (
  ServicioID BIGINT NOT NULL AUTO_INCREMENT,
  CategoriaServicioID BIGINT NOT NULL,
  Nombre VARCHAR(80) NOT NULL,
  Descripcion VARCHAR(255) NULL,
  Precio DECIMAL(10,2) NOT NULL,
  DuracionMin INT NOT NULL,
  Activo TINYINT(1) NOT NULL DEFAULT 1,
  PRIMARY KEY (ServicioID),
  UNIQUE KEY UQ_ServicioNombre (Nombre),
  CONSTRAINT FK_ServicioCategoria FOREIGN KEY (CategoriaServicioID) REFERENCES CategoriaServicio (CategoriaServicioID),
  CONSTRAINT CK_ServicioPrecio CHECK (Precio >= 0),
  CONSTRAINT CK_ServicioDuracion CHECK (DuracionMin > 0)
) ENGINE=InnoDB;

CREATE TABLE Cita (
  CitaID BIGINT NOT NULL AUTO_INCREMENT,
  MascotaID BIGINT NOT NULL,
  VeterinarioID BIGINT NOT NULL,
  FechaHora DATETIME NOT NULL,
  DuracionMin INT NOT NULL DEFAULT 30,
  Motivo VARCHAR(150) NOT NULL,
  Estado VARCHAR(3) NOT NULL DEFAULT 'PEN',
  UsuarioIngresa VARCHAR(16) NOT NULL,
  UsuarioCancela VARCHAR(16) NULL,
  FechaCancela DATETIME NULL,
  RazonCancela VARCHAR(100) NULL,
  Comentarios VARCHAR(255) NULL,
  PRIMARY KEY (CitaID),
  KEY IX_CitaVeterinarioFecha (VeterinarioID, FechaHora),
  CONSTRAINT FK_CitaMascota FOREIGN KEY (MascotaID) REFERENCES Mascota (MascotaID),
  CONSTRAINT FK_CitaVeterinario FOREIGN KEY (VeterinarioID) REFERENCES Veterinario (VeterinarioID),
  CONSTRAINT FK_CitaUsuarioIngresa FOREIGN KEY (UsuarioIngresa) REFERENCES Usuario (UsuarioID),
  CONSTRAINT FK_CitaUsuarioCancela FOREIGN KEY (UsuarioCancela) REFERENCES Usuario (UsuarioID),
  CONSTRAINT CK_CitaEstado CHECK (Estado IN ('PEN','ATE','CAN')),
  CONSTRAINT CK_CitaDuracion CHECK (DuracionMin > 0)
) ENGINE=InnoDB;

CREATE TABLE CitaDet (
  CitaID BIGINT NOT NULL,
  Renglon INT NOT NULL,
  ServicioID BIGINT NOT NULL,
  Precio DECIMAL(10,2) NOT NULL,
  PRIMARY KEY (CitaID, Renglon),
  CONSTRAINT FK_CitaDetCita FOREIGN KEY (CitaID) REFERENCES Cita (CitaID),
  CONSTRAINT FK_CitaDetServicio FOREIGN KEY (ServicioID) REFERENCES Servicio (ServicioID),
  CONSTRAINT CK_CitaDetPrecio CHECK (Precio >= 0)
) ENGINE=InnoDB;

CREATE TABLE Atencion (
  AtencionID BIGINT NOT NULL AUTO_INCREMENT,
  CitaID BIGINT NOT NULL,
  Fecha DATETIME NOT NULL,
  Peso DECIMAL(6,2) NULL,
  Temperatura DECIMAL(4,1) NULL,
  Sintomas VARCHAR(255) NULL,
  Diagnostico VARCHAR(255) NOT NULL,
  Tratamiento VARCHAR(255) NULL,
  Observaciones VARCHAR(255) NULL,
  UsuarioIngresa VARCHAR(16) NOT NULL,
  PRIMARY KEY (AtencionID),
  UNIQUE KEY UQ_AtencionCita (CitaID),
  CONSTRAINT FK_AtencionCita FOREIGN KEY (CitaID) REFERENCES Cita (CitaID),
  CONSTRAINT FK_AtencionUsuario FOREIGN KEY (UsuarioIngresa) REFERENCES Usuario (UsuarioID),
  CONSTRAINT CK_AtencionPeso CHECK (Peso IS NULL OR Peso >= 0)
) ENGINE=InnoDB;

CREATE TABLE AtencionDet (
  AtencionID BIGINT NOT NULL,
  Renglon INT NOT NULL,
  ServicioID BIGINT NOT NULL,
  Precio DECIMAL(10,2) NOT NULL,
  Cantidad INT NOT NULL,
  PRIMARY KEY (AtencionID, Renglon),
  CONSTRAINT FK_AtencionDetAtencion FOREIGN KEY (AtencionID) REFERENCES Atencion (AtencionID),
  CONSTRAINT FK_AtencionDetServicio FOREIGN KEY (ServicioID) REFERENCES Servicio (ServicioID),
  CONSTRAINT CK_AtencionDetPrecio CHECK (Precio >= 0),
  CONSTRAINT CK_AtencionDetCantidad CHECK (Cantidad > 0)
) ENGINE=InnoDB;

CREATE TABLE Vacuna (
  VacunaID BIGINT NOT NULL AUTO_INCREMENT,
  Nombre VARCHAR(60) NOT NULL,
  Descripcion VARCHAR(150) NULL,
  IntervaloDias INT NULL,
  Activo TINYINT(1) NOT NULL DEFAULT 1,
  PRIMARY KEY (VacunaID),
  UNIQUE KEY UQ_VacunaNombre (Nombre)
) ENGINE=InnoDB;

CREATE TABLE Vacunacion (
  VacunacionID BIGINT NOT NULL AUTO_INCREMENT,
  AtencionID BIGINT NOT NULL,
  MascotaID BIGINT NOT NULL,
  VacunaID BIGINT NOT NULL,
  Lote VARCHAR(30) NULL,
  FechaAplicacion DATE NOT NULL,
  ProximaDosis DATE NULL,
  PRIMARY KEY (VacunacionID),
  CONSTRAINT FK_VacunacionAtencion FOREIGN KEY (AtencionID) REFERENCES Atencion (AtencionID),
  CONSTRAINT FK_VacunacionMascota FOREIGN KEY (MascotaID) REFERENCES Mascota (MascotaID),
  CONSTRAINT FK_VacunacionVacuna FOREIGN KEY (VacunaID) REFERENCES Vacuna (VacunaID),
  CONSTRAINT CK_VacunacionProxima CHECK (ProximaDosis IS NULL OR ProximaDosis > FechaAplicacion)
) ENGINE=InnoDB;

CREATE TABLE Receta (
  RecetaID BIGINT NOT NULL AUTO_INCREMENT,
  AtencionID BIGINT NOT NULL,
  Fecha DATETIME NOT NULL,
  Indicaciones VARCHAR(255) NULL,
  PRIMARY KEY (RecetaID),
  UNIQUE KEY UQ_RecetaAtencion (AtencionID),
  CONSTRAINT FK_RecetaAtencion FOREIGN KEY (AtencionID) REFERENCES Atencion (AtencionID)
) ENGINE=InnoDB;

CREATE TABLE RecetaDet (
  RecetaID BIGINT NOT NULL,
  Renglon INT NOT NULL,
  Medicamento VARCHAR(80) NOT NULL,
  Dosis VARCHAR(50) NOT NULL,
  Frecuencia VARCHAR(50) NOT NULL,
  Duracion VARCHAR(50) NULL,
  PRIMARY KEY (RecetaID, Renglon),
  CONSTRAINT FK_RecetaDetReceta FOREIGN KEY (RecetaID) REFERENCES Receta (RecetaID)
) ENGINE=InnoDB;

CREATE TABLE Pago (
  PagoID BIGINT NOT NULL AUTO_INCREMENT,
  AtencionID BIGINT NOT NULL,
  ClienteID BIGINT NOT NULL,
  MetodoPagoID BIGINT NOT NULL,
  Fecha DATETIME NOT NULL,
  SubTotal DECIMAL(12,2) NOT NULL DEFAULT 0,
  ISV DECIMAL(12,2) NOT NULL DEFAULT 0,
  Total DECIMAL(12,2) NOT NULL DEFAULT 0,
  Estado VARCHAR(3) NOT NULL DEFAULT 'NOR',
  UsuarioIngresa VARCHAR(16) NOT NULL,
  UsuarioAnula VARCHAR(16) NULL,
  FechaAnula DATETIME NULL,
  RazonAnula VARCHAR(100) NULL,
  Comentarios VARCHAR(255) NULL,
  PRIMARY KEY (PagoID),
  UNIQUE KEY UQ_PagoAtencion (AtencionID),
  CONSTRAINT FK_PagoAtencion FOREIGN KEY (AtencionID) REFERENCES Atencion (AtencionID),
  CONSTRAINT FK_PagoCliente FOREIGN KEY (ClienteID) REFERENCES Cliente (ClienteID),
  CONSTRAINT FK_PagoMetodoPago FOREIGN KEY (MetodoPagoID) REFERENCES MetodoPago (MetodoPagoID),
  CONSTRAINT FK_PagoUsuarioIngresa FOREIGN KEY (UsuarioIngresa) REFERENCES Usuario (UsuarioID),
  CONSTRAINT FK_PagoUsuarioAnula FOREIGN KEY (UsuarioAnula) REFERENCES Usuario (UsuarioID),
  CONSTRAINT CK_PagoEstado CHECK (Estado IN ('NOR','ANU')),
  CONSTRAINT CK_PagoTotales CHECK (SubTotal >= 0 AND ISV >= 0 AND Total >= 0)
) ENGINE=InnoDB;

DELIMITER $$

CREATE TRIGGER trgInsertCita BEFORE INSERT ON Cita FOR EACH ROW
BEGIN
  IF NEW.Estado <> 'CAN' AND EXISTS (
    SELECT 1 FROM Cita c
    WHERE c.VeterinarioID = NEW.VeterinarioID AND c.Estado <> 'CAN'
      AND c.FechaHora < DATE_ADD(NEW.FechaHora, INTERVAL NEW.DuracionMin MINUTE)
      AND DATE_ADD(c.FechaHora, INTERVAL c.DuracionMin MINUTE) > NEW.FechaHora
  ) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'El veterinario ya tiene una cita en ese horario';
  END IF;
END$$

CREATE TRIGGER trgUpdateCita BEFORE UPDATE ON Cita FOR EACH ROW
BEGIN
  IF NEW.Estado <> 'CAN' AND (NEW.FechaHora <> OLD.FechaHora OR NEW.VeterinarioID <> OLD.VeterinarioID OR NEW.DuracionMin <> OLD.DuracionMin) AND EXISTS (
    SELECT 1 FROM Cita c
    WHERE c.CitaID <> NEW.CitaID AND c.VeterinarioID = NEW.VeterinarioID AND c.Estado <> 'CAN'
      AND c.FechaHora < DATE_ADD(NEW.FechaHora, INTERVAL NEW.DuracionMin MINUTE)
      AND DATE_ADD(c.FechaHora, INTERVAL c.DuracionMin MINUTE) > NEW.FechaHora
  ) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'El veterinario ya tiene una cita en ese horario';
  END IF;
END$$

CREATE TRIGGER trgInsertAtencion AFTER INSERT ON Atencion FOR EACH ROW
BEGIN
  UPDATE Cita SET Estado = 'ATE' WHERE CitaID = NEW.CitaID AND Estado = 'PEN';
END$$

CREATE TRIGGER trgInsertPago BEFORE INSERT ON Pago FOR EACH ROW
BEGIN
  DECLARE vSub DECIMAL(12,2);
  DECLARE vTasa DECIMAL(6,4);
  SELECT COALESCE(SUM(Precio * Cantidad), 0) INTO vSub FROM AtencionDet WHERE AtencionID = NEW.AtencionID;
  SELECT COALESCE(CAST(Valor AS DECIMAL(6,4)), 0.15) INTO vTasa FROM Configuracion WHERE Parametro = 'TasaISV';
  SET NEW.SubTotal = vSub;
  SET NEW.ISV = ROUND(vSub * vTasa, 2);
  SET NEW.Total = NEW.SubTotal + NEW.ISV;
END$$

CREATE TRIGGER trgDeleteRol BEFORE DELETE ON Rol FOR EACH ROW
BEGIN
  IF OLD.RolID = 1 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'No se puede eliminar el rol de administrador';
  END IF;
END$$

CREATE TRIGGER trgUpdateRol BEFORE UPDATE ON Rol FOR EACH ROW
BEGIN
  IF OLD.RolID = 1 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'No se puede modificar el rol de administrador';
  END IF;
END$$

CREATE TRIGGER trgUpdateAtencionDet BEFORE UPDATE ON AtencionDet FOR EACH ROW
BEGIN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'No se permite modificar el detalle de una atencion ya guardada';
END$$

DELIMITER ;

CREATE VIEW vwCitasDelDia AS
SELECT c.CitaID, c.FechaHora, c.Estado, c.Motivo, m.Nombre AS Mascota, cl.Nombre AS Propietario, cl.Celular, v.Nombre AS Veterinario
FROM Cita c
JOIN Mascota m ON m.MascotaID = c.MascotaID
JOIN Cliente cl ON cl.ClienteID = m.ClienteID
JOIN Veterinario v ON v.VeterinarioID = c.VeterinarioID
WHERE DATE(c.FechaHora) = CURDATE();

CREATE VIEW vwHistorialMascota AS
SELECT m.MascotaID, m.Nombre AS Mascota, c.CitaID, c.FechaHora, c.Estado, v.Nombre AS Veterinario, a.Diagnostico, a.Tratamiento
FROM Mascota m
JOIN Cita c ON c.MascotaID = m.MascotaID
JOIN Veterinario v ON v.VeterinarioID = c.VeterinarioID
LEFT JOIN Atencion a ON a.CitaID = c.CitaID;

CREATE VIEW vwIngresosMes AS
SELECT DATE_FORMAT(Fecha, '%Y-%m') AS Mes, COUNT(*) AS Pagos, SUM(SubTotal) AS SubTotal, SUM(ISV) AS ISV, SUM(Total) AS Total
FROM Pago
WHERE Estado = 'NOR'
GROUP BY DATE_FORMAT(Fecha, '%Y-%m');

CREATE VIEW vwIngresosServicio AS
SELECT s.ServicioID, s.Nombre AS Servicio, cs.Nombre AS Categoria, SUM(d.Cantidad) AS Veces, SUM(d.Cantidad * d.Precio) AS Ingreso
FROM AtencionDet d
JOIN Servicio s ON s.ServicioID = d.ServicioID
JOIN CategoriaServicio cs ON cs.CategoriaServicioID = s.CategoriaServicioID
JOIN Pago p ON p.AtencionID = d.AtencionID AND p.Estado = 'NOR'
GROUP BY s.ServicioID, s.Nombre, cs.Nombre;

CREATE VIEW vwVacunasPorVencer AS
SELECT vc.VacunacionID, m.Nombre AS Mascota, cl.Nombre AS Propietario, cl.Celular, va.Nombre AS Vacuna, vc.FechaAplicacion, vc.ProximaDosis
FROM Vacunacion vc
JOIN Mascota m ON m.MascotaID = vc.MascotaID
JOIN Cliente cl ON cl.ClienteID = m.ClienteID
JOIN Vacuna va ON va.VacunaID = vc.VacunaID
WHERE vc.ProximaDosis IS NOT NULL AND vc.ProximaDosis <= DATE_ADD(CURDATE(), INTERVAL 30 DAY);


INSERT INTO Rol (Nombre, Comentarios) VALUES
('Administrador', 'Acceso total al sistema'),
('Recepcionista', 'Agenda citas, registra clientes y cobra'),
('Veterinario', 'Registra atenciones, vacunas y recetas');

INSERT INTO Usuario (UsuarioID, RolID, Nombre, Email, Telefono, ClaveHash, Activo, UltimoAcceso) VALUES
('admin', 1, 'Samuel Mejia', 'admin@patitasfelices.hn', '9999-0001', '$2y$10$t/5YIL1dgCmmoiIYygxSzuFubRFKjD2K0JTwlKZpD8WEy3a/62gku', 1, '2026-12-01 08:15:00'),
('recepcion1', 2, 'Karla Fuentes', 'karla.fuentes@patitasfelices.hn', '9999-0002', '$2y$10$t/5YIL1dgCmmoiIYygxSzuFubRFKjD2K0JTwlKZpD8WEy3a/62gku', 1, '2026-12-01 08:15:00'),
('recepcion2', 2, 'Josue Banegas', 'josue.banegas@patitasfelices.hn', '9999-0003', '$2y$10$t/5YIL1dgCmmoiIYygxSzuFubRFKjD2K0JTwlKZpD8WEy3a/62gku', 1, '2026-12-01 08:15:00'),
('dra.rivera', 3, 'Daniela Rivera', 'daniela.rivera@patitasfelices.hn', '9999-0004', '$2y$10$t/5YIL1dgCmmoiIYygxSzuFubRFKjD2K0JTwlKZpD8WEy3a/62gku', 1, '2026-12-01 08:15:00'),
('dr.medina', 3, 'Marcos Medina', 'marcos.medina@patitasfelices.hn', '9999-0005', '$2y$10$t/5YIL1dgCmmoiIYygxSzuFubRFKjD2K0JTwlKZpD8WEy3a/62gku', 1, '2026-12-01 08:15:00'),
('dra.lopez', 3, 'Sofia Lopez', 'sofia.lopez@patitasfelices.hn', '9999-0006', '$2y$10$t/5YIL1dgCmmoiIYygxSzuFubRFKjD2K0JTwlKZpD8WEy3a/62gku', 1, '2026-12-01 08:15:00');

INSERT INTO Configuracion (Parametro, Valor, Descripcion) VALUES
('NombreClinica', 'Patitas Felices', 'Nombre de la clinica veterinaria'),
('DireccionClinica', 'Col. Moderna, San Pedro Sula', 'Direccion de la clinica'),
('TelefonoClinica', '2550-1234', 'Telefono de atencion'),
('TasaISV', '0.15', 'Tasa del impuesto sobre ventas'),
('DuracionCitaMin', '30', 'Duracion base de una cita en minutos'),
('MonedaSimbolo', 'L.', 'Simbolo de la moneda');

INSERT INTO MetodoPago (Nombre) VALUES
('Efectivo'),
('Tarjeta'),
('Transferencia'),
('Cheque');

INSERT INTO Cliente (Nombre, Identidad, Telefono, Celular, Email, Direccion, FechaRegistro, Activo) VALUES
('Carlos Mendoza', '0764-1979-61750', NULL, '9766-1791', 'carlos.mendoza@correo.hn', 'Col. Moderna, San Pedro Sula', '2026-07-03', 1),
('Ana Reyes', '0293-1986-86387', NULL, '9159-9313', 'ana.reyes@correo.hn', 'Barrio Suyapa, San Pedro Sula', '2025-02-08', 1),
('Luis Flores', '0277-1988-64810', '2550-7955', '9171-4943', 'luis.flores@correo.hn', 'Col. Moderna, San Pedro Sula', '2026-07-19', 1),
('Maria Castillo', '0222-2001-84115', NULL, '9226-4657', 'maria.castillo@correo.hn', 'Barrio Guamilito, San Pedro Sula', '2026-08-20', 1),
('Jorge Zelaya', '0227-1993-86748', NULL, '9506-1812', 'jorge.zelaya@correo.hn', 'Barrio Suyapa, San Pedro Sula', '2025-02-17', 1),
('Patricia Valle', '1241-2002-27455', '2550-2929', '9396-7867', 'patricia.valle@correo.hn', 'Barrio Suyapa, San Pedro Sula', '2026-07-08', 1),
('Roberto Pineda', '1270-1984-83434', NULL, '9935-3961', 'roberto.pineda@correo.hn', 'Col. Moderna, San Pedro Sula', '2026-08-19', 1),
('Gabriela Ortez', '1270-1995-34624', NULL, '9481-2596', 'gabriela.ortez@correo.hn', 'Col. Fesitranh, San Pedro Sula', '2025-03-06', 1),
('Fernando Aguilar', '1256-1976-91134', '2550-8005', '9310-9133', 'fernando.aguilar@correo.hn', 'Barrio Guamilito, San Pedro Sula', '2026-06-29', 1),
('Lucia Cardona', '1692-1985-71027', NULL, '9699-8424', 'lucia.cardona@correo.hn', 'Col. Trejo, San Pedro Sula', '2025-11-03', 1),
('Oscar Maradiaga', '0609-2000-33562', NULL, '9815-4999', 'oscar.maradiaga@correo.hn', 'Col. Moderna, San Pedro Sula', '2026-08-12', 1),
('Diana Euceda', '0715-1991-74895', '2550-5717', '9996-6627', 'diana.euceda@correo.hn', 'Barrio Guamilito, San Pedro Sula', '2026-04-05', 1),
('Pedro Funez', '1348-1977-25475', NULL, '9624-7850', 'pedro.funez@correo.hn', 'Barrio Suyapa, San Pedro Sula', '2025-12-17', 1),
('Sandra Bonilla', '0412-2004-74089', NULL, '9531-1642', 'sandra.bonilla@correo.hn', 'Barrio Guamilito, San Pedro Sula', '2025-03-21', 1),
('Hector Lagos', '1666-1992-85107', '2550-9137', '9908-6140', 'hector.lagos@correo.hn', 'Col. Trejo, San Pedro Sula', '2025-12-25', 1),
('Melissa Sanchez', '1288-2000-69795', NULL, '9170-2533', 'melissa.sanchez@correo.hn', 'Col. Trejo, San Pedro Sula', '2026-05-01', 1),
('Ricardo Nolasco', '1528-1996-18519', NULL, '9162-6072', 'ricardo.nolasco@correo.hn', 'Barrio Guamilito, San Pedro Sula', '2026-08-15', 1),
('Valeria Posas', '1496-2001-68411', '2550-1369', '9391-7320', 'valeria.posas@correo.hn', 'Barrio Guamilito, San Pedro Sula', '2025-12-22', 1),
('Andres Cerrato', '1046-1986-32026', NULL, '9725-2918', 'andres.cerrato@correo.hn', 'Res. Los Alamos, San Pedro Sula', '2025-03-02', 1),
('Monica Alvarado', '0547-1999-47674', NULL, '9232-5056', 'monica.alvarado@correo.hn', 'Res. Los Alamos, San Pedro Sula', '2026-02-05', 1),
('Kevin Rodas', '1117-1977-31805', '2550-3243', '9559-7580', 'kevin.rodas@correo.hn', 'Col. Fesitranh, San Pedro Sula', '2025-10-12', 1),
('Brenda Paz', '1778-1988-82118', NULL, '9385-7804', 'brenda.paz@correo.hn', 'Col. Trejo, San Pedro Sula', '2026-01-25', 1),
('Mauricio Urbina', '0573-1979-20876', NULL, '9280-3478', 'mauricio.urbina@correo.hn', 'Barrio Suyapa, San Pedro Sula', '2025-08-27', 1),
('Carolina Matute', '0125-1990-87217', '2550-3386', '9286-5304', 'carolina.matute@correo.hn', 'Col. Trejo, San Pedro Sula', '2025-01-05', 1),
('Eduardo Colindres', '0959-1992-58398', NULL, '9724-6220', 'eduardo.colindres@correo.hn', 'Barrio Suyapa, San Pedro Sula', '2026-06-12', 1),
('Rebeca Ardon', '1365-1995-98630', NULL, '9857-1884', 'rebeca.ardon@correo.hn', 'Res. Los Alamos, San Pedro Sula', '2026-07-27', 1);

INSERT INTO Especie (Nombre) VALUES
('Perro'),
('Gato'),
('Ave'),
('Conejo'),
('Hamster'),
('Tortuga');

INSERT INTO Raza (EspecieID, Nombre) VALUES
(1, 'Labrador'),
(1, 'Pastor Aleman'),
(1, 'Poodle'),
(1, 'Chihuahua'),
(1, 'Criollo'),
(1, 'Bulldog'),
(2, 'Siames'),
(2, 'Persa'),
(2, 'Criollo'),
(3, 'Canario'),
(3, 'Perico'),
(4, 'Cabeza de Leon'),
(5, 'Sirio'),
(6, 'Orejas Rojas');

INSERT INTO Mascota (ClienteID, EspecieID, RazaID, Nombre, Sexo, FechaNacimiento, Peso, Color, Esterilizado, Observaciones, Activo) VALUES
(1, 1, 4, 'Max', 'H', '2022-02-01', 6.9, 'Dorado', 0, NULL, 1),
(2, 1, 5, 'Luna', 'H', '2024-10-23', 19.03, 'Blanco', 1, NULL, 1),
(3, 2, 7, 'Rocky', 'H', '2016-12-26', 5.92, 'Gris', 0, NULL, 1),
(4, 2, 7, 'Mia', 'M', '2020-08-01', 4.92, 'Manchado', 1, NULL, 1),
(5, 2, 7, 'Toby', 'M', '2022-07-09', 4.36, 'Atigrado', 0, NULL, 1),
(6, 4, 12, 'Bella', 'H', '2024-04-07', 1.06, 'Gris', 1, NULL, 1),
(7, 6, 14, 'Simba', 'M', '2025-08-09', 2.75, 'Gris', 1, NULL, 1),
(8, 3, 10, 'Nala', 'H', '2017-02-23', 0.4, 'Negro', 1, NULL, 1),
(9, 2, 9, 'Rex', 'M', '2025-07-22', 3.1, 'Dorado', 1, NULL, 1),
(10, 2, 8, 'Coco', 'M', '2024-10-04', 2.96, 'Gris', 0, NULL, 1),
(11, 4, 12, 'Kira', 'M', '2026-03-12', 2.17, 'Negro', 1, NULL, 1),
(12, 5, 13, 'Thor', 'M', '2017-03-26', 0.1, 'Dorado', 0, NULL, 1),
(13, 3, 10, 'Lola', 'H', '2024-07-29', 0.09, 'Atigrado', 0, NULL, 1),
(14, 5, 13, 'Milo', 'M', '2023-09-21', 0.1, 'Gris', 1, NULL, 1),
(15, 2, 9, 'Zeus', 'H', '2019-09-17', 4.92, 'Dorado', 0, NULL, 1),
(16, 4, 12, 'Pelusa', 'M', '2021-11-01', 1.48, 'Atigrado', 0, NULL, 1),
(17, 6, 14, 'Oso', 'M', '2024-11-26', 2.71, 'Manchado', 0, NULL, 1),
(18, 1, 4, 'Canela', 'H', '2020-09-22', 15.31, 'Gris', 0, NULL, 1),
(19, 1, 5, 'Rufo', 'M', '2019-07-06', 12.27, 'Blanco', 1, NULL, 1),
(20, 1, 2, 'Mimi', 'H', '2023-06-23', 25.16, 'Manchado', 1, NULL, 1),
(21, 1, 1, 'Bruno', 'M', '2017-07-16', 23.27, 'Dorado', 0, NULL, 1),
(22, 1, 1, 'Chispa', 'M', '2021-06-02', 4.32, 'Negro', 0, NULL, 1),
(23, 1, 2, 'Duke', 'H', '2024-03-30', 30.1, 'Blanco', 0, NULL, 1),
(24, 6, 14, 'Maya', 'H', '2026-05-03', 1.62, 'Manchado', 1, NULL, 1),
(25, 2, 8, 'Pipo', 'M', '2020-10-28', 3.25, 'Gris', 1, NULL, 1),
(26, 6, 14, 'Nube', 'H', '2026-05-07', 2.6, 'Dorado', 0, NULL, 1),
(1, 2, 7, 'Tango', 'H', '2021-05-10', 3.44, 'Cafe', 0, NULL, 1),
(2, 6, 14, 'Lupita', 'M', '2024-01-24', 1.0, 'Negro', 1, NULL, 1),
(3, 4, 12, 'Blacky', 'M', '2022-01-10', 2.26, 'Manchado', 1, NULL, 1),
(4, 3, 11, 'Ginger', 'H', '2024-10-30', 0.1, 'Manchado', 0, NULL, 1),
(5, 5, 13, 'Copito', 'M', '2017-03-29', 0.16, 'Cafe', 1, NULL, 1),
(6, 6, 14, 'Frida', 'H', '2017-02-18', 1.16, 'Atigrado', 0, NULL, 1);

INSERT INTO Especialidad (Nombre) VALUES
('Medicina General'),
('Cirugia'),
('Dermatologia'),
('Estetica y Peluqueria'),
('Medicina Felina');

INSERT INTO Veterinario (EspecialidadID, UsuarioID, Nombre, Colegiacion, Telefono, Email, Activo) VALUES
(1, 'dra.rivera', 'Daniela Rivera', 'CMVH-1042', '9999-0004', 'daniela.rivera@patitasfelices.hn', 1),
(2, 'dr.medina', 'Marcos Medina', 'CMVH-0877', '9999-0005', 'marcos.medina@patitasfelices.hn', 1),
(5, 'dra.lopez', 'Sofia Lopez', 'CMVH-1190', '9999-0006', 'sofia.lopez@patitasfelices.hn', 1),
(4, NULL, 'Gerson Almendarez', 'CMVH-1255', '9999-0007', 'gerson.almendarez@patitasfelices.hn', 1),
(3, NULL, 'Paola Chinchilla', 'CMVH-1311', '9999-0008', 'paola.chinchilla@patitasfelices.hn', 1);

INSERT INTO HorarioVeterinario (VeterinarioID, DiaSemana, HoraInicio, HoraFin) VALUES
(1, 1, '08:00:00', '12:00:00'),
(1, 2, '08:00:00', '12:00:00'),
(1, 3, '08:00:00', '12:00:00'),
(1, 4, '08:00:00', '12:00:00'),
(1, 5, '08:00:00', '12:00:00'),
(1, 6, '08:00:00', '12:00:00'),
(2, 1, '13:00:00', '17:00:00'),
(2, 2, '13:00:00', '17:00:00'),
(2, 3, '13:00:00', '17:00:00'),
(2, 4, '13:00:00', '17:00:00'),
(2, 5, '13:00:00', '17:00:00'),
(2, 6, '08:00:00', '12:00:00'),
(3, 1, '08:00:00', '12:00:00'),
(3, 2, '08:00:00', '12:00:00'),
(3, 3, '08:00:00', '12:00:00'),
(3, 4, '08:00:00', '12:00:00'),
(3, 5, '08:00:00', '12:00:00'),
(3, 6, '08:00:00', '12:00:00'),
(4, 1, '13:00:00', '17:00:00'),
(4, 2, '13:00:00', '17:00:00'),
(4, 3, '13:00:00', '17:00:00'),
(4, 4, '13:00:00', '17:00:00'),
(4, 5, '13:00:00', '17:00:00'),
(4, 6, '08:00:00', '12:00:00'),
(5, 1, '08:00:00', '12:00:00'),
(5, 2, '08:00:00', '12:00:00'),
(5, 3, '08:00:00', '12:00:00'),
(5, 4, '08:00:00', '12:00:00'),
(5, 5, '08:00:00', '12:00:00'),
(5, 6, '08:00:00', '12:00:00');

INSERT INTO CategoriaServicio (Nombre) VALUES
('Consulta'),
('Vacunacion'),
('Desparasitacion'),
('Cirugia'),
('Estetica'),
('Laboratorio');

INSERT INTO Servicio (CategoriaServicioID, Nombre, Descripcion, Precio, DuracionMin) VALUES
(1, 'Consulta general', 'Revision medica de rutina', 350, 30),
(1, 'Consulta de emergencia', 'Atencion prioritaria fuera de horario', 700, 45),
(1, 'Control post operatorio', 'Seguimiento despues de una cirugia', 200, 20),
(2, 'Vacuna antirrabica', 'Dosis anual contra la rabia', 250, 15),
(2, 'Vacuna multiple canina', 'Proteccion contra parvovirus y moquillo', 400, 15),
(2, 'Vacuna triple felina', 'Proteccion contra rinotraqueitis y panleucopenia', 380, 15),
(3, 'Desparasitacion interna', 'Tableta o suspension oral', 150, 15),
(3, 'Desparasitacion externa', 'Pipeta contra pulgas y garrapatas', 220, 15),
(4, 'Esterilizacion', 'Cirugia de esterilizacion con anestesia', 2500, 90),
(4, 'Limpieza dental', 'Profilaxis dental con ultrasonido', 1200, 60),
(4, 'Sutura de herida', 'Limpieza y cierre de heridas menores', 800, 40),
(5, 'Bano medicado', 'Bano con shampoo medicado', 300, 45),
(5, 'Corte de pelo', 'Corte y arreglo segun la raza', 350, 60),
(5, 'Corte de unas', 'Recorte seguro de unas', 80, 10),
(6, 'Hemograma completo', 'Analisis de sangre', 450, 20),
(6, 'Examen de heces', 'Coproparasitologico', 180, 15);

INSERT INTO Vacuna (Nombre, Descripcion, IntervaloDias) VALUES
('Antirrabica', 'Contra la rabia', 365),
('Multiple canina', 'Parvovirus, moquillo, hepatitis', 365),
('Triple felina', 'Rinotraqueitis, calicivirus, panleucopenia', 365),
('Bordetella', 'Tos de las perreras', 180),
('Leucemia felina', 'Contra el virus de leucemia felina', 365);

INSERT INTO Cita (MascotaID, VeterinarioID, FechaHora, DuracionMin, Motivo, Estado, UsuarioIngresa, UsuarioCancela, FechaCancela, RazonCancela) VALUES
(6, 2, '2026-09-01 13:30:00', 30, 'Vacunacion anual', 'PEN', 'recepcion1', NULL, NULL, NULL),
(11, 3, '2026-09-04 09:00:00', 30, 'Vomito y diarrea', 'PEN', 'recepcion2', NULL, NULL, NULL),
(16, 4, '2026-09-07 15:30:00', 30, 'Herida en la pata', 'PEN', 'recepcion1', NULL, NULL, NULL),
(21, 5, '2026-09-10 11:00:00', 30, 'Picazon en la piel', 'PEN', 'recepcion2', NULL, NULL, NULL),
(26, 1, '2026-09-16 09:30:00', 30, 'Desparasitacion', 'PEN', 'recepcion1', NULL, NULL, NULL),
(31, 2, '2026-09-19 15:00:00', 30, 'Revision dental', 'PEN', 'recepcion2', NULL, NULL, NULL),
(4, 3, '2026-09-22 11:30:00', 30, 'Cojera', 'PEN', 'recepcion1', NULL, NULL, NULL),
(9, 4, '2026-09-25 13:00:00', 30, 'Falta de apetito', 'PEN', 'recepcion2', NULL, NULL, NULL),
(14, 5, '2026-09-28 09:30:00', 30, 'Bano medicado', 'PEN', 'recepcion1', NULL, NULL, NULL),
(19, 1, '2026-10-01 10:00:00', 30, 'Esterilizacion programada', 'PEN', 'recepcion2', NULL, NULL, NULL),
(24, 2, '2026-10-07 13:30:00', 30, 'Tos persistente', 'PEN', 'recepcion1', NULL, NULL, NULL),
(29, 3, '2026-10-10 09:00:00', 30, 'Control general', 'PEN', 'recepcion2', NULL, NULL, NULL),
(2, 4, '2026-10-13 15:30:00', 30, 'Vacunacion anual', 'PEN', 'recepcion1', NULL, NULL, NULL),
(7, 5, '2026-10-16 11:00:00', 30, 'Vomito y diarrea', 'PEN', 'recepcion2', NULL, NULL, NULL),
(12, 1, '2026-10-19 08:30:00', 30, 'Herida en la pata', 'PEN', 'recepcion1', NULL, NULL, NULL),
(17, 2, '2026-10-22 14:00:00', 30, 'Picazon en la piel', 'PEN', 'recepcion2', NULL, NULL, NULL),
(22, 3, '2026-10-28 11:30:00', 30, 'Desparasitacion', 'PEN', 'recepcion1', NULL, NULL, NULL),
(27, 4, '2026-10-31 13:00:00', 30, 'Revision dental', 'PEN', 'recepcion2', NULL, NULL, NULL),
(32, 5, '2026-11-03 09:30:00', 30, 'Cojera', 'PEN', 'recepcion1', NULL, NULL, NULL),
(5, 1, '2026-11-06 10:00:00', 30, 'Falta de apetito', 'PEN', 'recepcion2', NULL, NULL, NULL),
(10, 2, '2026-11-09 16:30:00', 30, 'Bano medicado', 'PEN', 'recepcion1', NULL, NULL, NULL),
(15, 3, '2026-11-12 08:00:00', 30, 'Esterilizacion programada', 'PEN', 'recepcion2', NULL, NULL, NULL),
(20, 4, '2026-11-18 15:30:00', 30, 'Tos persistente', 'PEN', 'recepcion1', NULL, NULL, NULL),
(25, 5, '2026-11-21 11:00:00', 30, 'Control general', 'PEN', 'recepcion2', NULL, NULL, NULL),
(30, 1, '2026-11-24 08:30:00', 30, 'Vacunacion anual', 'PEN', 'recepcion1', NULL, NULL, NULL),
(3, 2, '2026-11-27 14:00:00', 30, 'Vomito y diarrea', 'PEN', 'recepcion2', NULL, NULL, NULL),
(8, 3, '2026-11-30 10:30:00', 30, 'Herida en la pata', 'CAN', 'recepcion1', 'recepcion1', '2026-11-29 10:30:00', 'El cliente aviso que no puede asistir'),
(13, 4, '2026-12-03 16:00:00', 30, 'Picazon en la piel', 'CAN', 'recepcion2', 'recepcion2', '2026-12-02 16:00:00', 'El cliente aviso que no puede asistir'),
(18, 5, '2026-12-09 09:30:00', 30, 'Desparasitacion', 'CAN', 'recepcion1', 'recepcion1', '2026-12-08 09:30:00', 'El cliente aviso que no puede asistir'),
(23, 1, '2026-12-03 09:00:00', 30, 'Revision dental', 'PEN', 'recepcion2', NULL, NULL, NULL),
(28, 2, '2026-12-04 10:00:00', 30, 'Cojera', 'PEN', 'recepcion1', NULL, NULL, NULL),
(1, 3, '2026-12-05 11:00:00', 30, 'Falta de apetito', 'PEN', 'recepcion2', NULL, NULL, NULL),
(6, 4, '2026-12-06 09:00:00', 30, 'Bano medicado', 'PEN', 'recepcion1', NULL, NULL, NULL),
(11, 5, '2026-12-07 10:00:00', 30, 'Esterilizacion programada', 'PEN', 'recepcion2', NULL, NULL, NULL);

INSERT INTO CitaDet (CitaID, Renglon, ServicioID, Precio) VALUES
(1, 1, 5, 400),
(2, 1, 15, 450),
(3, 1, 15, 450),
(4, 1, 1, 350),
(5, 1, 5, 400),
(6, 1, 15, 450),
(7, 1, 1, 350),
(8, 1, 5, 400),
(9, 1, 5, 400),
(10, 1, 12, 300),
(11, 1, 7, 150),
(12, 1, 8, 220),
(13, 1, 1, 350),
(14, 1, 8, 220),
(15, 1, 7, 150),
(16, 1, 4, 250),
(17, 1, 5, 400),
(18, 1, 8, 220),
(19, 1, 4, 250),
(20, 1, 4, 250),
(21, 1, 5, 400),
(22, 1, 5, 400),
(23, 1, 12, 300),
(24, 1, 12, 300),
(25, 1, 8, 220),
(26, 1, 12, 300),
(27, 1, 1, 350),
(28, 1, 12, 300),
(29, 1, 5, 400),
(30, 1, 7, 150),
(31, 1, 8, 220),
(32, 1, 1, 350),
(33, 1, 15, 450),
(34, 1, 5, 400);

INSERT INTO Atencion (CitaID, Fecha, Peso, Temperatura, Sintomas, Diagnostico, Tratamiento, Observaciones, UsuarioIngresa) VALUES
(1, '2026-09-01 13:30:00', 1.06, 37.9, 'Vacunacion anual', 'Dermatitis alergica', 'Tratamiento indicado segun el diagnostico', NULL, 'dr.medina'),
(2, '2026-09-04 09:00:00', 2.17, 38.3, 'Vomito y diarrea', 'Sarro dental moderado', 'Tratamiento indicado segun el diagnostico', NULL, 'dra.lopez'),
(3, '2026-09-07 15:30:00', 1.48, 38.7, 'Herida en la pata', 'Paciente sano', 'Tratamiento indicado segun el diagnostico', NULL, 'dra.rivera'),
(4, '2026-09-10 11:00:00', 23.27, 39.6, 'Picazon en la piel', 'Parasitosis intestinal', 'Tratamiento indicado segun el diagnostico', NULL, 'dra.rivera'),
(5, '2026-09-16 09:30:00', 2.6, 38.3, 'Desparasitacion', 'Infeccion respiratoria leve', 'Tratamiento indicado segun el diagnostico', NULL, 'dra.rivera'),
(6, '2026-09-19 15:00:00', 0.16, 38.6, 'Revision dental', 'Parasitosis intestinal', 'Tratamiento indicado segun el diagnostico', NULL, 'dr.medina'),
(7, '2026-09-22 11:30:00', 4.92, 39.6, 'Cojera', 'Parasitosis intestinal', 'Tratamiento indicado segun el diagnostico', NULL, 'dra.lopez'),
(8, '2026-09-25 13:00:00', 3.1, 37.8, 'Falta de apetito', 'Infeccion respiratoria leve', 'Tratamiento indicado segun el diagnostico', NULL, 'dra.rivera'),
(9, '2026-09-28 09:30:00', 0.1, 38.5, 'Bano medicado', 'Parasitosis intestinal', 'Tratamiento indicado segun el diagnostico', NULL, 'dra.rivera'),
(10, '2026-10-01 10:00:00', 12.27, 38.1, 'Esterilizacion programada', 'Gastroenteritis leve', 'Tratamiento indicado segun el diagnostico', NULL, 'dra.rivera'),
(11, '2026-10-07 13:30:00', 1.62, 38.0, 'Tos persistente', 'Sarro dental moderado', 'Tratamiento indicado segun el diagnostico', NULL, 'dr.medina'),
(12, '2026-10-10 09:00:00', 2.26, 38.3, 'Control general', 'Otitis externa', 'Tratamiento indicado segun el diagnostico', NULL, 'dra.lopez'),
(13, '2026-10-13 15:30:00', 19.03, 39.4, 'Vacunacion anual', 'Infeccion respiratoria leve', 'Tratamiento indicado segun el diagnostico', NULL, 'dra.rivera'),
(14, '2026-10-16 11:00:00', 2.75, 38.5, 'Vomito y diarrea', 'Infeccion respiratoria leve', 'Tratamiento indicado segun el diagnostico', NULL, 'dra.rivera'),
(15, '2026-10-19 08:30:00', 0.1, 39.0, 'Herida en la pata', 'Infeccion respiratoria leve', 'Tratamiento indicado segun el diagnostico', NULL, 'dra.rivera'),
(16, '2026-10-22 14:00:00', 2.71, 39.1, 'Picazon en la piel', 'Parasitosis intestinal', 'Tratamiento indicado segun el diagnostico', NULL, 'dr.medina'),
(17, '2026-10-28 11:30:00', 4.32, 38.0, 'Desparasitacion', 'Sarro dental moderado', 'Tratamiento indicado segun el diagnostico', NULL, 'dra.lopez'),
(18, '2026-10-31 13:00:00', 3.44, 38.4, 'Revision dental', 'Paciente sano', 'Tratamiento indicado segun el diagnostico', NULL, 'dra.rivera'),
(19, '2026-11-03 09:30:00', 1.16, 39.1, 'Cojera', 'Dermatitis alergica', 'Tratamiento indicado segun el diagnostico', NULL, 'dra.rivera'),
(20, '2026-11-06 10:00:00', 4.36, 38.5, 'Falta de apetito', 'Parasitosis intestinal', 'Tratamiento indicado segun el diagnostico', NULL, 'dra.rivera'),
(21, '2026-11-09 16:30:00', 2.96, 39.5, 'Bano medicado', 'Sarro dental moderado', 'Tratamiento indicado segun el diagnostico', NULL, 'dr.medina'),
(22, '2026-11-12 08:00:00', 4.92, 38.0, 'Esterilizacion programada', 'Parasitosis intestinal', 'Tratamiento indicado segun el diagnostico', NULL, 'dra.lopez'),
(23, '2026-11-18 15:30:00', 25.16, 38.6, 'Tos persistente', 'Parasitosis intestinal', 'Tratamiento indicado segun el diagnostico', NULL, 'dra.rivera'),
(24, '2026-11-21 11:00:00', 3.25, 38.1, 'Control general', 'Sarro dental moderado', 'Tratamiento indicado segun el diagnostico', NULL, 'dra.rivera'),
(25, '2026-11-24 08:30:00', 0.1, 39.4, 'Vacunacion anual', 'Esguince leve', 'Tratamiento indicado segun el diagnostico', NULL, 'dra.rivera'),
(26, '2026-11-27 14:00:00', 5.92, 38.8, 'Vomito y diarrea', 'Otitis externa', 'Tratamiento indicado segun el diagnostico', NULL, 'dr.medina');

INSERT INTO AtencionDet (AtencionID, Renglon, ServicioID, Precio, Cantidad) VALUES
(1, 1, 5, 400, 1),
(2, 1, 15, 450, 1),
(3, 1, 15, 450, 1),
(3, 2, 16, 180, 1),
(4, 1, 1, 350, 1),
(5, 1, 5, 400, 1),
(6, 1, 15, 450, 1),
(6, 2, 16, 180, 1),
(7, 1, 1, 350, 1),
(8, 1, 5, 400, 1),
(9, 1, 5, 400, 1),
(9, 2, 15, 450, 1),
(10, 1, 12, 300, 1),
(11, 1, 7, 150, 1),
(12, 1, 8, 220, 1),
(12, 2, 15, 450, 1),
(13, 1, 1, 350, 1),
(14, 1, 8, 220, 1),
(15, 1, 7, 150, 1),
(15, 2, 16, 180, 1),
(16, 1, 4, 250, 1),
(17, 1, 5, 400, 1),
(18, 1, 8, 220, 1),
(18, 2, 16, 180, 1),
(19, 1, 4, 250, 1),
(20, 1, 4, 250, 1),
(21, 1, 5, 400, 1),
(21, 2, 16, 180, 1),
(22, 1, 5, 400, 1),
(23, 1, 12, 300, 1),
(24, 1, 12, 300, 1),
(24, 2, 16, 180, 1),
(25, 1, 8, 220, 1),
(26, 1, 12, 300, 1);

INSERT INTO Vacunacion (AtencionID, MascotaID, VacunaID, Lote, FechaAplicacion, ProximaDosis) VALUES
(1, 6, 2, 'LT-3415', '2026-09-01', '2027-09-01'),
(5, 26, 2, 'LT-9462', '2026-09-16', '2027-09-16'),
(8, 9, 2, 'LT-8519', '2026-09-25', '2027-09-25'),
(9, 14, 2, 'LT-2222', '2026-09-28', '2027-09-28'),
(16, 17, 1, 'LT-7818', '2026-10-22', '2027-10-22'),
(17, 22, 2, 'LT-6428', '2026-10-28', '2027-10-28'),
(19, 32, 1, 'LT-5748', '2026-11-03', '2027-11-03'),
(20, 5, 1, 'LT-7437', '2026-11-06', '2027-11-06'),
(21, 10, 2, 'LT-1790', '2026-11-09', '2027-11-09'),
(22, 15, 2, 'LT-5679', '2026-11-12', '2027-11-12');

INSERT INTO Receta (AtencionID, Fecha, Indicaciones) VALUES
(2, '2026-09-04 09:00:00', 'Dar con alimento y mantener hidratacion'),
(4, '2026-09-10 11:00:00', 'Dar con alimento y mantener hidratacion'),
(6, '2026-09-19 15:00:00', 'Dar con alimento y mantener hidratacion'),
(8, '2026-09-25 13:00:00', 'Dar con alimento y mantener hidratacion'),
(10, '2026-10-01 10:00:00', 'Dar con alimento y mantener hidratacion'),
(12, '2026-10-10 09:00:00', 'Dar con alimento y mantener hidratacion'),
(14, '2026-10-16 11:00:00', 'Dar con alimento y mantener hidratacion'),
(16, '2026-10-22 14:00:00', 'Dar con alimento y mantener hidratacion'),
(18, '2026-10-31 13:00:00', 'Dar con alimento y mantener hidratacion'),
(20, '2026-11-06 10:00:00', 'Dar con alimento y mantener hidratacion'),
(22, '2026-11-12 08:00:00', 'Dar con alimento y mantener hidratacion'),
(24, '2026-11-21 11:00:00', 'Dar con alimento y mantener hidratacion'),
(26, '2026-11-27 14:00:00', 'Dar con alimento y mantener hidratacion');

INSERT INTO RecetaDet (RecetaID, Renglon, Medicamento, Dosis, Frecuencia, Duracion) VALUES
(1, 1, 'Probiotico en pasta', '2 ml', 'Cada 24 horas', '5 dias'),
(1, 2, 'Meloxicam 1.5mg', '1/2 tableta', 'Cada 24 horas', '5 dias'),
(2, 1, 'Amoxicilina 250mg', '1 tableta', 'Cada 12 horas', '7 dias'),
(2, 2, 'Meloxicam 1.5mg', '1/2 tableta', 'Cada 24 horas', '5 dias'),
(3, 1, 'Amoxicilina 250mg', '1 tableta', 'Cada 12 horas', '7 dias'),
(3, 2, 'Meloxicam 1.5mg', '1/2 tableta', 'Cada 24 horas', '5 dias'),
(4, 1, 'Amoxicilina 250mg', '1 tableta', 'Cada 12 horas', '7 dias'),
(4, 2, 'Shampoo de clorhexidina', 'Segun indicacion', 'Dos veces por semana', '3 semanas'),
(5, 1, 'Gotas oticas', '4 gotas', 'Cada 12 horas', '10 dias'),
(5, 2, 'Probiotico en pasta', '2 ml', 'Cada 24 horas', '5 dias'),
(6, 1, 'Probiotico en pasta', '2 ml', 'Cada 24 horas', '5 dias'),
(6, 2, 'Meloxicam 1.5mg', '1/2 tableta', 'Cada 24 horas', '5 dias'),
(7, 1, 'Meloxicam 1.5mg', '1/2 tableta', 'Cada 24 horas', '5 dias'),
(7, 2, 'Amoxicilina 250mg', '1 tableta', 'Cada 12 horas', '7 dias'),
(8, 1, 'Probiotico en pasta', '2 ml', 'Cada 24 horas', '5 dias'),
(8, 2, 'Shampoo de clorhexidina', 'Segun indicacion', 'Dos veces por semana', '3 semanas'),
(9, 1, 'Shampoo de clorhexidina', 'Segun indicacion', 'Dos veces por semana', '3 semanas'),
(9, 2, 'Amoxicilina 250mg', '1 tableta', 'Cada 12 horas', '7 dias'),
(10, 1, 'Shampoo de clorhexidina', 'Segun indicacion', 'Dos veces por semana', '3 semanas'),
(10, 2, 'Amoxicilina 250mg', '1 tableta', 'Cada 12 horas', '7 dias'),
(11, 1, 'Meloxicam 1.5mg', '1/2 tableta', 'Cada 24 horas', '5 dias'),
(11, 2, 'Gotas oticas', '4 gotas', 'Cada 12 horas', '10 dias'),
(12, 1, 'Shampoo de clorhexidina', 'Segun indicacion', 'Dos veces por semana', '3 semanas'),
(12, 2, 'Amoxicilina 250mg', '1 tableta', 'Cada 12 horas', '7 dias'),
(13, 1, 'Amoxicilina 250mg', '1 tableta', 'Cada 12 horas', '7 dias'),
(13, 2, 'Gotas oticas', '4 gotas', 'Cada 12 horas', '10 dias');

INSERT INTO Pago (AtencionID, ClienteID, MetodoPagoID, Fecha, Estado, UsuarioIngresa) VALUES
(1, 6, 2, '2026-09-01 13:30:00', 'NOR', 'recepcion1'),
(2, 11, 3, '2026-09-04 09:00:00', 'NOR', 'recepcion2'),
(3, 16, 1, '2026-09-07 15:30:00', 'NOR', 'recepcion1'),
(4, 21, 2, '2026-09-10 11:00:00', 'NOR', 'recepcion2'),
(5, 26, 3, '2026-09-16 09:30:00', 'NOR', 'recepcion1'),
(6, 5, 1, '2026-09-19 15:00:00', 'NOR', 'recepcion2'),
(7, 4, 2, '2026-09-22 11:30:00', 'NOR', 'recepcion1'),
(8, 9, 3, '2026-09-25 13:00:00', 'NOR', 'recepcion2'),
(9, 14, 1, '2026-09-28 09:30:00', 'NOR', 'recepcion1'),
(10, 19, 2, '2026-10-01 10:00:00', 'NOR', 'recepcion2'),
(11, 24, 3, '2026-10-07 13:30:00', 'NOR', 'recepcion1'),
(12, 3, 1, '2026-10-10 09:00:00', 'NOR', 'recepcion2'),
(13, 2, 2, '2026-10-13 15:30:00', 'NOR', 'recepcion1'),
(14, 7, 3, '2026-10-16 11:00:00', 'NOR', 'recepcion2'),
(15, 12, 1, '2026-10-19 08:30:00', 'NOR', 'recepcion1'),
(16, 17, 2, '2026-10-22 14:00:00', 'NOR', 'recepcion2'),
(17, 22, 3, '2026-10-28 11:30:00', 'NOR', 'recepcion1'),
(18, 1, 1, '2026-10-31 13:00:00', 'NOR', 'recepcion2'),
(19, 6, 2, '2026-11-03 09:30:00', 'NOR', 'recepcion1'),
(20, 5, 3, '2026-11-06 10:00:00', 'NOR', 'recepcion2'),
(21, 10, 1, '2026-11-09 16:30:00', 'NOR', 'recepcion1'),
(22, 15, 2, '2026-11-12 08:00:00', 'NOR', 'recepcion2'),
(23, 20, 3, '2026-11-18 15:30:00', 'NOR', 'recepcion1'),
(24, 25, 1, '2026-11-21 11:00:00', 'NOR', 'recepcion2'),
(25, 4, 2, '2026-11-24 08:30:00', 'NOR', 'recepcion1'),
(26, 3, 3, '2026-11-27 14:00:00', 'NOR', 'recepcion2');

INSERT INTO Bitacora (UsuarioID, Accion, Detalle, Fecha) VALUES
('recepcion1', 'Cita creada', 'Se agendo una cita', '2026-11-01 17:00:00'),
('recepcion2', 'Atencion registrada', 'Se guardo una consulta', '2026-11-02 10:00:00'),
('dra.rivera', 'Pago registrado', 'Se cobro una atencion', '2026-11-03 03:00:00'),
('dr.medina', 'Inicio de sesion', 'Ingreso al sistema', '2026-11-03 20:00:00'),
('dra.lopez', 'Cita creada', 'Se agendo una cita', '2026-11-04 13:00:00'),
('admin', 'Atencion registrada', 'Se guardo una consulta', '2026-11-05 06:00:00'),
('recepcion1', 'Pago registrado', 'Se cobro una atencion', '2026-11-05 23:00:00'),
('recepcion2', 'Inicio de sesion', 'Ingreso al sistema', '2026-11-06 16:00:00'),
('dra.rivera', 'Cita creada', 'Se agendo una cita', '2026-11-07 09:00:00'),
('dr.medina', 'Atencion registrada', 'Se guardo una consulta', '2026-11-08 02:00:00'),
('dra.lopez', 'Pago registrado', 'Se cobro una atencion', '2026-11-08 19:00:00'),
('admin', 'Inicio de sesion', 'Ingreso al sistema', '2026-11-09 12:00:00'),
('recepcion1', 'Cita creada', 'Se agendo una cita', '2026-11-10 05:00:00'),
('recepcion2', 'Atencion registrada', 'Se guardo una consulta', '2026-11-10 22:00:00'),
('dra.rivera', 'Pago registrado', 'Se cobro una atencion', '2026-11-11 15:00:00'),
('dr.medina', 'Inicio de sesion', 'Ingreso al sistema', '2026-11-12 08:00:00'),
('dra.lopez', 'Cita creada', 'Se agendo una cita', '2026-11-13 01:00:00'),
('admin', 'Atencion registrada', 'Se guardo una consulta', '2026-11-13 18:00:00'),
('recepcion1', 'Pago registrado', 'Se cobro una atencion', '2026-11-14 11:00:00'),
('recepcion2', 'Inicio de sesion', 'Ingreso al sistema', '2026-11-15 04:00:00'),
('dra.rivera', 'Cita creada', 'Se agendo una cita', '2026-11-15 21:00:00'),
('dr.medina', 'Atencion registrada', 'Se guardo una consulta', '2026-11-16 14:00:00'),
('dra.lopez', 'Pago registrado', 'Se cobro una atencion', '2026-11-17 07:00:00'),
('admin', 'Inicio de sesion', 'Ingreso al sistema', '2026-11-18 00:00:00'),
('recepcion1', 'Cita creada', 'Se agendo una cita', '2026-11-18 17:00:00'),
('recepcion2', 'Atencion registrada', 'Se guardo una consulta', '2026-11-19 10:00:00'),
('dra.rivera', 'Pago registrado', 'Se cobro una atencion', '2026-11-20 03:00:00'),
('dr.medina', 'Inicio de sesion', 'Ingreso al sistema', '2026-11-20 20:00:00'),
('dra.lopez', 'Cita creada', 'Se agendo una cita', '2026-11-21 13:00:00'),
('admin', 'Atencion registrada', 'Se guardo una consulta', '2026-11-22 06:00:00');
