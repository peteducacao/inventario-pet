ALTER TABLE componentes ADD COLUMN localizacao_foto TEXT NOT NULL DEFAULT '';
CREATE TABLE IF NOT EXISTS localizacoes_salvas (nome TEXT PRIMARY KEY COLLATE NOCASE);
INSERT OR IGNORE INTO localizacoes_salvas(nome) SELECT DISTINCT trim(localizacao) FROM componentes WHERE trim(localizacao) <> '';
CREATE TRIGGER IF NOT EXISTS localizacao_salva_insert AFTER INSERT ON componentes WHEN trim(NEW.localizacao) <> '' BEGIN
  INSERT OR IGNORE INTO localizacoes_salvas(nome) VALUES(trim(NEW.localizacao));
END;
CREATE TRIGGER IF NOT EXISTS localizacao_salva_update AFTER UPDATE OF localizacao ON componentes WHEN trim(NEW.localizacao) <> '' BEGIN
  INSERT OR IGNORE INTO localizacoes_salvas(nome) VALUES(trim(NEW.localizacao));
END;
