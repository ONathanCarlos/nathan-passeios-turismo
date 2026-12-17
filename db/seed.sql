INSERT INTO public.reservas(id,nome,telefone,destino,data_viagem,passageiros,status) VALUES
('da000000-0000-4000-8000-000000000001','Grupo exemplo A','00000000001','Exemplo escuna','2026-12-17',4,'concluida'),
('da000000-0000-4000-8000-000000000002','Grupo exemplo B','00000000002','Exemplo escuna','2026-12-17',1,'concluida'),
('da000000-0000-4000-8000-000000000003','Pendente exemplo','00000000003','Exemplo escuna','2026-12-17',20,'pendente'),
('da000000-0000-4000-8000-000000000004','Legado exemplo','00000000004','Exemplo escuna','2026-12-17',20,'concluida') ON CONFLICT(id) DO NOTHING;
INSERT INTO public.reserva_voucher_emissoes(id,reserva_id,request_id,request_proof_hash,request_expires_at,codigo_reserva,codigo_numero,idioma,total_pessoas,status) VALUES
('da100000-0000-4000-8000-000000000001','da000000-0000-4000-8000-000000000001','da200000-0000-4000-8000-000000000001','synthetic-not-a-token','2027-01-01', 'EXEMPLO-DATA-A',900001,'pt',4,'issued'),
('da100000-0000-4000-8000-000000000002','da000000-0000-4000-8000-000000000002','da200000-0000-4000-8000-000000000002','synthetic-not-a-token','2027-01-01', 'EXEMPLO-DATA-B',900002,'pt',2,'issued') ON CONFLICT(id) DO NOTHING;
INSERT INTO public.reserva_passeios(id,emissao_id,ordem,tour_key,codigo_passeio,nome_snapshot,data_viagem,horario_snapshot) VALUES
('da300000-0000-4000-8000-000000000001','da100000-0000-4000-8000-000000000001',1,'escuna','EXEMPLO-DATA-A-1','Exemplo escuna','2026-12-17','Exemplo'),
('da300000-0000-4000-8000-000000000002','da100000-0000-4000-8000-000000000002',1,'escuna','EXEMPLO-DATA-B-1','Exemplo escuna','2026-12-17','Exemplo'),
('da300000-0000-4000-8000-000000000003','da100000-0000-4000-8000-000000000001',2,'arraial','EXEMPLO-DATA-A-2','Exemplo componente pacote','2026-12-18','Exemplo') ON CONFLICT(id) DO NOTHING;
INSERT INTO public.tour_day_occupancy(tour_key,travel_date,external_seats) VALUES
('escuna','2026-12-17',0),('catamara','2026-12-17',35),('jardineira','2026-12-17',11),('arraial','2026-12-17',30),('cabofrio','2026-12-17',0),
('escuna','2026-12-18',0),('arraial','2026-12-18',0) ON CONFLICT(tour_key,travel_date) DO NOTHING;
INSERT INTO public.reservation_seat_confirmations(reservation_id,tour_key,travel_date,adults,children) VALUES
('da000000-0000-4000-8000-000000000001','escuna','2026-12-17',4,0),
('da000000-0000-4000-8000-000000000002','escuna','2026-12-17',1,1) ON CONFLICT(reservation_id,tour_key,travel_date) DO NOTHING;
