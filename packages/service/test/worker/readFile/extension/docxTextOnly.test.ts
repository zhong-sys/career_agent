import { expect, it, vi } from 'vitest';
import JSZip from 'jszip';
import { readDocsFile } from '@fastgpt/service/worker/readFile/extension/docx';

it('extracts actual DOCX text without uploading embedded images in preview mode', async () => {
  const zip = new JSZip();
  zip.file(
    '[Content_Types].xml',
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'
  );
  zip.file(
    '_rels/.rels',
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'
  );
  zip.file(
    'word/document.xml',
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Synthetic Resume: Python RAG project, retrieval and citation validation.</w:t></w:r></w:p></w:body></w:document>'
  );
  zip.file('word/media/photo.png', Buffer.from('synthetic-photo'));
  const uploadFile = vi.fn();
  const result = await readDocsFile(
    {
      buffer: await zip.generateAsync({ type: 'nodebuffer' }),
      extension: 'docx',
      encoding: 'utf-8'
    },
    { textOnly: true, uploadFile }
  );
  expect(result.rawText).toContain('Synthetic Resume: Python RAG project');
  expect(result.rawText).not.toContain('photo');
  expect(uploadFile).not.toHaveBeenCalled();
});
