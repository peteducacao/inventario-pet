-- Alteração incremental; mantém todos os materiais existentes por quantidade.
ALTER TABLE componentes ADD COLUMN localizacao TEXT NOT NULL DEFAULT '';
ALTER TABLE componentes ADD COLUMN modo_estoque TEXT NOT NULL DEFAULT 'quantidade' CHECK (modo_estoque IN ('quantidade','disponibilidade'));
