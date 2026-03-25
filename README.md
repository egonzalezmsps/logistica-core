# App de Logística (Slack AI Agent)

Esta es una aplicación para Slack desarrollada con Node.js y el framework [Bolt for JavaScript](https://slack.dev/bolt-js). Actúa como un agente de inteligencia artificial (AI) enfocado en logística, integrando funcionalidades de OpenAI para asistir a los usuarios a través del panel de asistente de Slack, cotizar envíos, procesar pedidos y otros flujos operativos.

## 🗂 Estructura del Proyecto

El proyecto está organizado de la siguiente manera:

```text
logistica-app/
├── app.js               # Punto de entrada principal de la aplicación. Inicializa Bolt y los listeners.
├── package.json         # Manejo de dependencias y scripts del proyecto.
├── manifest.json        # Archivo de manifiesto de la App de Slack (para instalar en el workspace).
├── orders.json          # Archivo de base de datos local para almacenar los pedidos.
├── agent/               # Lógica del Agente de IA interactuando con OpenAI.
│   ├── llm-caller.js    # Servicio encargado de comunicarse con la API de OpenAI.
│   ├── price-estimator.js # Utilidad de estimación de precios de logística.
│   ├── prompts.js       # Contexto y Prompts del sistema utilizados por el LLM.
│   └── tools/           # Herramientas (functions) que el modelo de IA puede ejecutar (ej. revisar y actualizar órdenes de logística).
├── listeners/           # Manejadores de los distintos eventos entrantes de Slack.
│   ├── actions/         # Interacciones con botones y modales (confirmar, procesar, enviar pedidos).
│   ├── assistant/       # Lógica encargada de gestionar los hilos y mensajes del Asistente de IA en Slack.
│   ├── events/          # Eventos generales como menciones de la app (@app_mention).
│   └── views/           # Renderizado de interfaces de usuario (Modales, formularios de pedidos, feedback).
└── utils/               # Funciones utilitarias asociadas al almacenamiento e información general.
```

## 🚀 Requisitos Previos

- **Node.js**: Asegúrate de tener Node.js instalado (idealmente versión 18+).
- **Workspace de Slack**: Un workspace de desarrollo de Slack donde tengas permisos para instalar aplicaciones.
- **Cuenta de OpenAI**: Requerirás generar una API Key válida para que el agente LLM pueda funcionar.

## ⚙️ Pasos para Ejecutar el Proyecto

Sigue estos pasos para levantar la aplicación en tu entorno local:

### 1. Clonar o acceder al proyecto
Abre una terminal y navega hasta la carpeta del proyecto:
```bash
cd logistica-app
```

### 2. Instalar dependencias
Instala los paquetes necesarios utilizando NPM:
```bash
npm install
```

### 3. Configurar Variables de Entorno y la API de OPENAI
El proyecto requiere configuraciones clave de Slack y, fundamentalmente, **la API Key de OpenAI** para la inteligencia artificial.

1. Crea un archivo llamado `.env` en la raíz del proyecto.
2. Agrega las siguientes variables dentro de tu archivo `.env`:

```env
# Tokens de conexión y autenticación de Slack
SLACK_BOT_TOKEN=xoxb-tu-bot-token
SLACK_APP_TOKEN=xapp-tu-app-token

# API Key de OpenAI (¡Requerido y vital para que el Agente pueda procesar contexto!)
OPENAI_API_KEY=sk-tu-clave-de-openai
```

> **⚠️ Importante sobre OpenAI**: Puedes obtener tu API Key en [platform.openai.com/api-keys](https://platform.openai.com/api-keys). Si no proporcionas esta clave, el agente (configurado en `agent/llm-caller.js`) fallará y tu app no podrá responder de forma inteligente.
> 
> **Nota sobre Slack**: Para obtener los tokens de Slack, debes crear la app en [api.slack.com/apps](https://api.slack.com/apps) importando el archivo `manifest.json`. Recuerda generar un **App-Level Token** con el scope `connections:write` para poder usar el modo *Socket Mode* (esencial para desarrollo local).

### 4. Iniciar la aplicación
Por último, inicia el servidor en modo desarrollo:
```bash
npm start
```

Deberías ver en la consola un mensaje indicando que el entorno se conectó: `⚡️ Bolt app is running!`. 
¡Tu asistente inteligente  ya está listo para ayudarte en Slack!
