# Подтверждение стороннего MCP

Microsoft Learn — платформа официальной технической документации Microsoft. Microsoft Learn MCP Server позволяет ИИ-агенту искать документацию и получать полный текст выбранной страницы через инструменты. В Tutor Booking этот сервер использован для проверки порядка сохранения и публикации изменений Git при подготовке проекта к сдаче.

На оригинальном скриншоте из Codex виден вызов `microsoft_docs_fetch` с адресом раздела `https://learn.microsoft.com/devops/develop/git/git-share-code#save-changes` и фрагментом ответа с текстом страницы **Save and share code with Git**.

![Оригинальный скриншот Microsoft Learn MCP в Codex](<evidence/mcp-20261202/image(3).png>)

**02.12.2026** при подготовке сдаваемого комплекта отдельно записан прогон Microsoft Learn MCP Server, версия сервера `1.0.0`.

- Сервер: `https://learn.microsoft.com/api/mcp`.
- Транспорт: Streamable HTTP, прямой MCP-клиент, а не обычный веб-поиск.
- `initialize` установил соединение; `tools/list` подтвердил доступность инструментов.
- `microsoft_docs_search` получил запрос `git add git commit staging area save and share code Git` и вернул результаты официальной документации.
- `microsoft_docs_fetch` получил URL `https://learn.microsoft.com/en-us/devops/develop/git/git-share-code` и вернул текст страницы **Save and share code with Git**.

Из документации: `git add` подготавливает изменения, `git commit` сохраняет подготовленный снимок в локальной истории, а отправка в общий репозиторий выполняется отдельно через `git push`. Это использовано для проверки порядка сохранения и публикации сдаваемой версии. MCP не является зависимостью самого сервиса записи.

[Запись запросов и ответов JSON-RPC](evidence/mcp-20261202/requests-and-responses.json) содержит входные данные и ответы сервера для прогона от 02.12.2026.

Источник: [Microsoft Learn, Save and share code with Git](https://learn.microsoft.com/en-us/devops/develop/git/git-share-code).
