/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { registerSingleton, InstantiationType } from '../../../../platform/instantiation/common/extensions.js';
import { IAiToolRegistryService } from '../common/aiToolRegistryService.js';
import { AiToolRegistryService } from './aiToolRegistryService.js';
import { IAiToolResolverService } from '../common/aiToolResolverService.js';
import { AiToolResolverService } from './aiToolResolverService.js';

// Register AI Tools services
registerSingleton(IAiToolRegistryService, AiToolRegistryService, InstantiationType.Delayed);
registerSingleton(IAiToolResolverService, AiToolResolverService, InstantiationType.Delayed);

