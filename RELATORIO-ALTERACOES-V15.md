# AgroLink Moçambique — V15

## Alterações
- Adicionado controlo mostrar/ocultar em todos os campos de palavra-passe encontrados no frontend: início de sessão, registo, recuperação/definição, alteração de palavra-passe e criação de administrador.
- O controlo alterna entre `password` e `text` sem modificar o valor introduzido.
- O botão único «Sair da conta» foi colocado no fim de Minha conta > Segurança e privacidade.
- Removido o botão de saída duplicado do rodapé geral de Minha conta. No ecrã obrigatório de termos, a acção de recusa passou a chamar-se «Não aceitar os termos».
- Mantidas as 18 permissões administrativas e os restantes fluxos.

## Verificações
- `node --check js/app.js` executado com sucesso.
- Confirmado que os campos de palavra-passe do frontend usam o helper de visualização.
- Não foram feitas alterações no Supabase nem no projecto real.
