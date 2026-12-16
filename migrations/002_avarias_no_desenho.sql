-- Avarias marcadas no desenho do veículo (etapa 4): vista e ponto tocado, em unidades do desenho.
-- Avarias antigas ficam com os campos vazios e continuam aparecendo na lista.
ALTER TABLE avarias ADD COLUMN IF NOT EXISTS vista text;
ALTER TABLE avarias ADD COLUMN IF NOT EXISTS pos_x real;
ALTER TABLE avarias ADD COLUMN IF NOT EXISTS pos_y real;
