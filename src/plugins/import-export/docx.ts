import type { TextDocumentFormat } from '../../protocols/formatting.ts';
import { assertNotAborted } from '../../services/async-control.ts';
import { Utf8ChunkEncoder } from '../../services/text-streams.ts';
import { createZipStream,type ZipStreamEntry } from '../../services/zip-writer.ts';

const encoder = new TextEncoder();
const DOCX_TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

export async function createDocx(
  title: string,
  textParts: Iterable<string> | AsyncIterable<string>,
  format: TextDocumentFormat,
  signal?: AbortSignal,
): Promise<Blob> {
  const created = new Date().toISOString();
  const [prefix, suffix] = documentFrame(title, format);
  async function* documentBytes() {
    const utf8 = new Utf8ChunkEncoder();
    yield utf8.encode(prefix);
    for await (const text of textParts) {
      for (let offset = 0; offset < text.length; offset += 4096) {
        assertNotAborted(signal);
        yield utf8.encode(escapeXml(text.slice(offset, offset + 4096)).replace(/\n/gu, '</w:t><w:br/><w:t xml:space="preserve">'));
      }
    }
    yield utf8.encode(suffix, true);
  }
  const entries: ZipStreamEntry[] = [
    xmlEntry('[Content_Types].xml', contentTypesXml()),
    xmlEntry('_rels/.rels', rootRelationshipsXml()),
    xmlEntry('docProps/app.xml', appPropertiesXml()),
    xmlEntry('docProps/core.xml', corePropertiesXml(title, created)),
    { path: 'word/document.xml', data: documentBytes() },
    xmlEntry('word/_rels/document.xml.rels', documentRelationshipsXml()),
    xmlEntry('word/styles.xml', stylesXml(format)),
  ];
  return createZipStream(entries, signal, DOCX_TYPE);
}

function documentFrame(title: string, format: TextDocumentFormat): readonly [string, string] {
  const size = Math.round(format.fontSize * 2);
  const color = normalizeHex(format.color);
  const line = Math.round(format.lineHeight * 240);
  const after = Math.round(format.paragraphSpacing * format.fontSize * 20);
  const firstLine = Math.round(format.firstLineIndent * format.fontSize * 20);
  const spacing = Math.round(format.letterSpacing * 20);
  const titleContent = escapeXml(title);
  return [`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p>
      <w:r>
        <w:rPr><w:b/><w:sz w:val="${size}"/><w:szCs w:val="${size}"/><w:color w:val="${color}"/></w:rPr>
        <w:t xml:space="preserve">${titleContent}</w:t>
      </w:r>
    </w:p>
    <w:p>
      <w:pPr><w:spacing w:line="${line}" w:lineRule="auto" w:after="${after}"/><w:ind w:firstLine="${firstLine}"/></w:pPr>
      <w:r>
        <w:rPr>${format.fontWeight >= 600 ? '<w:b/>' : ''}<w:sz w:val="${size}"/><w:szCs w:val="${size}"/><w:color w:val="${color}"/><w:spacing w:val="${spacing}"/></w:rPr>
        <w:t xml:space="preserve">`, `</w:t>
      </w:r>
    </w:p>
    <w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr>
  </w:body>
</w:document>`];
}

function stylesXml(format: TextDocumentFormat): string {
  const size = Math.round(format.fontSize * 2);
  const color = normalizeHex(format.color);
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:docDefaults>
    <w:rPrDefault><w:rPr><w:rFonts w:ascii="Aptos" w:eastAsia="等线" w:hAnsi="Aptos"/><w:sz w:val="${size}"/><w:szCs w:val="${size}"/><w:color w:val="${color}"/></w:rPr></w:rPrDefault>
  </w:docDefaults>
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>
</w:styles>`;
}

function contentTypesXml(): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
  <Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>
  <Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>
</Types>`;
}

function rootRelationshipsXml(): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>
</Relationships>`;
}

function documentRelationshipsXml(): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;
}

function corePropertiesXml(title: string, created: string): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
  <dc:title>${escapeXml(title)}</dc:title><dc:creator>Echo-8</dc:creator><cp:lastModifiedBy>Echo-8</cp:lastModifiedBy>
  <dcterms:created xsi:type="dcterms:W3CDTF">${created}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${created}</dcterms:modified>
</cp:coreProperties>`;
}

function appPropertiesXml(): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes"><Application>Echo-8</Application></Properties>`;
}

function xmlEntry(path: string, xml: string): ZipStreamEntry {
  return { path, data: [encoder.encode(xml)] };
}

function normalizeHex(value: string): string {
  return /^#[0-9a-f]{6}$/iu.test(value) ? value.slice(1).toUpperCase() : '2F3035';
}

function escapeXml(value: string): string {
  return value
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/gu, '')
    .replace(/&/gu, '&amp;')
    .replace(/</gu, '&lt;')
    .replace(/>/gu, '&gt;')
    .replace(/"/gu, '&quot;');
}
