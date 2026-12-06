# Plano: voz da Alice e Offload

## O que será feito
- Usar a síntese de voz da Lovable na nuvem para as respostas faladas da Alice, sem depender de uma chave externa da ElevenLabs.
- Corrigir o reconhecimento para iniciar em Português (Brasil), respeitando outro idioma quando escolhido nas definições do MindFlow.
- No Offload, evitar duas capturas simultâneas do microfone e enviar a fala automaticamente após uma pausa natural, mantendo os comandos de parar e cancelar.
- Cobrir cancelamento de áudio, idioma e envio após silêncio com testes; verificar o resultado no preview.

## Detalhes técnicos
- Confirmar no catálogo do workspace o modelo padrão disponível para fala e usar o SDK oficial da Lovable numa função autenticada.
- Validar texto e idioma no servidor e devolver áudio reproduzível; limpar corretamente pedido, player, temporizadores e URL ao cancelar.
- Guardar a preferência de idioma explícita separadamente da deteção automática do idioma do dispositivo; na ausência de escolha, usar `pt-BR`.
- Atualizar as regras técnicas do projeto e a lista de tarefas. A reprodução final no APK físico continuará a precisar de teste no telemóvel.