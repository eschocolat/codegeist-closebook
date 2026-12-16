import { useState } from 'react';
import { Box, Button, Heading, Inline, Modal, SectionMessage, Stack, Text, TextArea } from '@forge/react';

export interface UpdateSectionProps {
  text: string;
  busy: boolean;
  projectName: string | null;
  onRegenerate: () => void;
}

/**
 * The draft is deterministic Markdown produced by the backend, so what is copied
 * here is exactly what the `draft-client-update` MCP tool returns. Copying uses the
 * browser clipboard when the app is allowed to; otherwise a selectable panel opens
 * so nothing is ever silently lost.
 */
export function UpdateSection({ text, busy, projectName, onRegenerate }: UpdateSectionProps) {
  const [copied, setCopied] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);

  const copy = async () => {
    try {
      const clipboard = typeof navigator !== 'undefined' ? navigator.clipboard : undefined;
      if (clipboard?.writeText) {
        await clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 3000);
        return;
      }
    } catch {
      // fall through to the manual panel
    }
    setManualOpen(true);
  };

  return (
    <Stack space="space.200">
      <Inline space="space.150" alignBlock="center" spread="space-between">
        <Stack space="space.050">
          <Heading as="h3" size="small">
            Client update draft
          </Heading>
          <Text color="color.text.subtle">
            {projectName ? `${projectName} · ` : ''}Generated from the same figures as the summary — no language model writes a number.
          </Text>
        </Stack>
        <Inline space="space.100">
          <Button appearance="subtle" isDisabled={busy} onClick={onRegenerate}>
            Regenerate
          </Button>
          <Button appearance="primary" isDisabled={busy || text === ''} onClick={copy}>
            Copy Markdown
          </Button>
        </Inline>
      </Inline>

      {copied ? (
        <SectionMessage appearance="success" title="Copied">
          <Text>Paste it into an email, a Confluence page or an invoice note.</Text>
        </SectionMessage>
      ) : null}

      <Box
        padding="space.100"
        xcss={{
          borderWidth: 'border.width',
          borderStyle: 'solid',
          borderColor: 'color.border',
          borderRadius: 'border.radius.200',
          backgroundColor: 'elevation.surface',
        }}
      >
        <TextArea
          id="closebook-draft"
          value={text}
          isReadOnly
          isMonospaced
          minimumRows={18}
          resize="vertical"
          aria-label="Client update draft"
        />
      </Box>

      <Text size="small" color="color.text.subtle">
        The same draft is exposed to agents as the draft-client-update tool (rovo:mcp); the numbers come from this panel's code, not from a model.
      </Text>

      {manualOpen ? (
        <Modal title="Copy the draft" onClose={() => setManualOpen(false)} width="large">
          <Stack space="space.150">
            <Text>The clipboard is not available in this context. Select the text below and copy it manually.</Text>
            <TextArea id="closebook-draft-manual" value={text} isReadOnly isMonospaced minimumRows={14} aria-label="Client update draft for manual copy" />
            <Inline space="space.100">
              <Button appearance="primary" onClick={() => setManualOpen(false)}>
                Close
              </Button>
            </Inline>
          </Stack>
        </Modal>
      ) : null}
    </Stack>
  );
}
